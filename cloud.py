"""Optional Firebase identity and owner-scoped Firestore lab storage."""
import os
import re
import time
from urllib.parse import quote

from itsdangerous import BadData, URLSafeSerializer

from engine import cleanup, new_lab


class CloudError(Exception):
    def __init__(self, message, status=503):
        super().__init__(message)
        self.status = status


def configuration():
    project = os.environ.get("FIREBASE_PROJECT_ID", "").strip()
    api_key = os.environ.get("FIREBASE_API_KEY", "").strip()
    app_id = os.environ.get("FIREBASE_APP_ID", "").strip()
    if not (re.fullmatch(r"[a-z][a-z0-9-]{4,28}[a-z0-9]", project) and api_key and app_id):
        return None
    return dict(projectId=project, authDomain=project + ".firebaseapp.com",
                apiKey=api_key, appId=app_id)


def verify(token, project):
    # Import lazily so a local, offline lab can run with Flask alone.
    import requests
    from google.auth import exceptions
    from google.auth.transport.requests import Request
    from google.oauth2.id_token import verify_firebase_token
    if not token or len(token) > 8192:
        raise CloudError("Please sign in again.", 401)
    try:
        claims = verify_firebase_token(token, Request(), audience=project)
    except (exceptions.TransportError, requests.RequestException) as exc:
        raise CloudError("Firebase is temporarily unavailable. Please retry.") from exc
    except (ValueError, TypeError, KeyError, exceptions.GoogleAuthError) as exc:
        raise CloudError("Please sign in again.", 401) from exc
    return identity(claims, project)


def identity(claims, project):
    uid = claims.get("sub", "")
    method = claims.get("firebase", {}).get("sign_in_provider")
    if (claims.get("iss") != "https://securetoken.google.com/" + project
            or claims.get("aud") != project or not isinstance(uid, str)
            or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", uid)
            or method not in ("google.com", "password")
            or not isinstance(claims.get("email"), str)):
        raise CloudError("Invalid account for this project.", 401)
    if claims.get("email_verified") is not True:
        raise CloudError("Verify your email before opening your account.", 403)
    return uid, claims["email"], method


def firestore(token, project, uid, action, body, adjust):
    import requests
    # The user's ID token enforces Firestore Rules. The server also authenticates
    # snapshots so a direct client write can never inject markup into the lab.
    key = os.environ.get("ZERO_LAB_KEY", "")
    if len(key) < 32:
        raise CloudError("Cloud storage has not been configured.")
    signer = URLSafeSerializer(key, salt="zero-trace-v1/" + uid)
    url = ("https://firestore.googleapis.com/v1/projects/" + project
           + "/databases/(default)/documents/labs/" + quote(uid, safe=""))
    headers = {"Authorization": "Bearer " + token}
    try:
        fetch = requests.get(url, headers=headers, timeout=8)
        now = int(time.time())
        if fetch.status_code == 404:
            lab = new_lab(now)
            version = {"currentDocument.exists": "false"}
        elif fetch.status_code == 200:
            doc = fetch.json()
            lab = signer.loads(doc["fields"]["snapshot"]["stringValue"])
            version = {"currentDocument.updateTime": doc["updateTime"]}
        else:
            raise CloudError("Cloud lab could not be opened. Check access and retry.")
        cleanup(lab, now)
        if action != "state":
            problem = adjust(lab, action, body, now)
            if problem:
                raise CloudError("That action is invalid or the lock has expired.", 400)
        if action != "state" or fetch.status_code == 404:
            payload = {"fields": {"snapshot": {"stringValue": signer.dumps(lab)}}}
            saved = requests.patch(url, headers=headers, json=payload, params=version, timeout=8)
            if saved.status_code in (409, 412) or (
                    saved.status_code == 400 and "FAILED_PRECONDITION" in saved.text):
                raise CloudError("This lab changed in another tab. Reload to sync.", 409)
            if saved.status_code != 200:
                raise CloudError("Changes were not saved. Reload and try again.")
        return lab
    except (BadData, ValueError, TypeError, KeyError) as exc:
        raise CloudError("Could not verify the saved lab. No data was overwritten.") from exc
    except requests.RequestException as exc:
        raise CloudError("Cloud storage could not be reached. Reload to check the latest state.") from exc
