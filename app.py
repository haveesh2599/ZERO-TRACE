"""ZERO TRACE • same-origin Flask API and SQLite storage."""
import json
import os
import re
import secrets
import sqlite3
import time
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.security import check_password_hash, generate_password_hash

from engine import OPTIONS, SCENARIOS, cleanup, new_lab, record, simulate
import cloud

app = Flask(__name__)
app.config.update(MAX_CONTENT_LENGTH=4096,
                  DATABASE=os.getenv("ZERO_DB", str(Path(app.instance_path) / "lab.db")),
                  GUEST_ONLY=os.getenv("ZERO_GUEST_ONLY") == "1",
                  FIREBASE=cloud.configuration(),
                  FIRESTORE=os.getenv("ZERO_FIRESTORE") == "1",
                  SECURE=os.getenv("ZERO_HTTPS") == "1")
TTL = 7 * 86400
DUMMY = generate_password_hash(secrets.token_urlsafe(32))


def connect():
    path = Path(app.config["DATABASE"])
    path.parent.mkdir(exist_ok=True, parents=True)
    db = sqlite3.connect(path, timeout=8)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript("""
        CREATE TABLE IF NOT EXISTS labs (
            id INTEGER PRIMARY KEY, name TEXT UNIQUE, password TEXT, data TEXT NOT NULL, seen INTEGER);
        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY, lab INTEGER REFERENCES labs(id) ON DELETE CASCADE, expires INTEGER);
        CREATE TABLE IF NOT EXISTS attempts (
            key TEXT PRIMARY KEY, count INTEGER, since INTEGER, until INTEGER);
    """)
    return db


@app.after_request
def headers(response):
    csp = "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'"
    if app.config["FIREBASE"]:
        domain = "https://" + app.config["FIREBASE"]["authDomain"]
        csp += ("; script-src 'self' https://www.gstatic.com https://apis.google.com https://www.google.com"
                "; connect-src 'self' https://*.googleapis.com https://www.gstatic.com " + domain +
                "; frame-src 'self' https://accounts.google.com https://www.google.com " + domain)
        response.headers["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups"
    response.headers.update({
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": csp,
        "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
    })
    return response


@app.get("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.get("/health")
def health():
    return jsonify(status="ok", guest_only=app.config["GUEST_ONLY"] and not app.config["FIREBASE"],
                   firebase=bool(app.config["FIREBASE"]), firestore=app.config["FIRESTORE"])


@app.get("/auth-config")
def auth_config():
    return jsonify(firebase=app.config["FIREBASE"], firestore=app.config["FIRESTORE"])


def error(message, code=400):
    return jsonify(error=message), code


def valid_policy(p):
    return (isinstance(p, dict) and set(p) == set(OPTIONS) | {"locations"}
            and type(p["locations"]) is bool
            and all(type(p[k]) is int and p[k] in choices for k, choices in OPTIONS.items()))


def adjust(lab, action, body, now):
    if action == "run" and body.get("scenario") in SCENARIOS:
        simulate(lab, body["scenario"], now)
    elif action == "manual" and type(body.get("valid")) is bool:
        record(lab, now, "manual", "demo", "Singapore", body["valid"], None)
    elif action == "unlock" and isinstance(body.get("key"), str) and body["key"] in lab["locks"]:
        del lab["locks"][body["key"]]
    elif action == "policy" and valid_policy(body.get("policy")):
        lab.update(policy=body["policy"], failures={})
    elif action == "reset" and type(body.get("seed")) is bool:
        lab.update(new_lab(now, body["seed"], lab["policy"]))
    else:
        return error("Invalid request or lock already expired. Refresh the page and try again.")


def authenticate(db, row, body, now, action):
    name, password = body.get("name"), body.get("password")
    if not isinstance(name, str) or not re.fullmatch("[a-zA-Z0-9_]{3,24}", name) or not isinstance(password, str) or not 12 <= len(password) <= 128:
        return None, error("Use a 3–24 character username and a 12–128 character password.")
    name = name.lower()
    # Separate from all adjustable lab rules. The browser cannot set this counter.
    keys = ["name:" + name, "client:" + str(request.remote_addr)]
    for key in keys:
        attempt = db.execute("SELECT * FROM attempts WHERE key=?", (key,)).fetchone()
        if attempt and attempt["until"] > now:
            return None, error("Too many attempts. Please wait a minute.", 429)
    target = db.execute("SELECT * FROM labs WHERE name=?", (name,)).fetchone()
    if action == "register" and not target and row["name"] is None:
        db.execute("UPDATE labs SET name=?, password=? WHERE id=?",
                   (name, generate_password_hash(password), row["id"]))
        return row["id"], None
    if action == "signin" and check_password_hash(target["password"] if target else DUMMY, password) and target:
        db.execute("DELETE FROM attempts WHERE key=?", (keys[0],))
        return target["id"], None
    for key, limit in zip(keys, (5, 25)):
        previous = db.execute("SELECT * FROM attempts WHERE key=?", (key,)).fetchone()
        count = previous["count"] + 1 if previous and previous["since"] > now - 300 else 1
        since = previous["since"] if count > 1 else now
        db.execute("INSERT OR REPLACE INTO attempts VALUES(?,?,?,?)",
                   (key, count, since, now + 60 if count >= limit else 0))
    return None, error("Could not sign in. Check your details or choose another username.", 401)


@app.route("/api/<action>", methods=["GET", "POST"])
def api(action):
    if (app.config["GUEST_ONLY"] or app.config["FIREBASE"]) and action in ("register", "signin", "signout"):
        return error("Profiles are disabled on this temporary demo.", 403)
    if request.headers.get("X-Zero-Trace") != "lab" or request.headers.get("Sec-Fetch-Site", "same-origin") not in ("same-origin", "none"):
        return error("Use the application on the same origin.", 403)
    if (action == "state") != (request.method == "GET"):
        return error("Unsupported method.", 405)
    body = {} if action == "state" else request.get_json(silent=True)
    if not isinstance(body, dict):
        return error("Expected JSON.")
    identity = None
    if "Authorization" in request.headers:
        scheme, _, bearer = request.headers["Authorization"].partition(" ")
        config = app.config["FIREBASE"]
        if not config or scheme.lower() != "bearer":
            return error("Invalid authentication method.", 401)
        try:
            identity = cloud.verify(bearer, config["projectId"])
            uid, email, provider = identity
            if app.config["FIRESTORE"]:
                lab = cloud.firestore(bearer, config["projectId"], uid, action, body, adjust)
                return jsonify(**lab, now=int(time.time()), name=email, provider=provider,
                               guest_only=False, persistent=True)
        except cloud.CloudError as exc:
            return error(str(exc), exc.status)
    db = connect()
    try:
        with db:
            # Serialize read/modify/write including simultaneous attempts from multiple tabs.
            db.execute("BEGIN IMMEDIATE")
            now = int(time.time())
            db.execute("DELETE FROM sessions WHERE expires <= ?", (now,))
            db.execute("DELETE FROM labs WHERE name IS NULL AND seen <= ?", (now - TTL,))
            db.execute("DELETE FROM attempts WHERE since < ?", (now - 600,))
            token = request.cookies.get("zt")
            row = db.execute("SELECT l.* FROM labs l JOIN sessions s ON l.id=s.lab WHERE token=?", (token,)).fetchone()
            if identity:
                # Never bind a Firebase lab to the ambient guest cookie.
                marker = "fb:" + uid
                row = db.execute("SELECT * FROM labs WHERE name=?", (marker,)).fetchone()
                if row is None:
                    db.execute("INSERT INTO labs (name,data,seen) VALUES (?,?,?)",
                               (marker, json.dumps(new_lab(now)), now))
                    row = db.execute("SELECT * FROM labs WHERE name=?", (marker,)).fetchone()
            elif not row and action != "state":
                return error("Session expired. Reload to open your lab.", 401)
            elif not row or action in ("register", "signin", "signout"):
                if action in ("signin", "register"):
                    lab_id, problem = authenticate(db, row, body, now, action)
                    if problem:
                        return problem
                else:
                    lab_id = db.execute("INSERT INTO labs (data,seen) VALUES (?,?)",
                                        (json.dumps(new_lab(now)), now)).lastrowid
                db.execute("DELETE FROM sessions WHERE token=?", (token,))
                token = secrets.token_urlsafe(32)
                db.execute("INSERT INTO sessions VALUES(?,?,?)", (token, lab_id, now + TTL))
                row = db.execute("SELECT * FROM labs WHERE id=?", (lab_id,)).fetchone()
            lab = json.loads(row["data"])
            cleanup(lab, now)
            if action not in ("state", "register", "signin", "signout"):
                problem = adjust(lab, action, body, now)
                if problem:
                    return problem
            db.execute("UPDATE labs SET data=?, seen=? WHERE id=?", (json.dumps(lab), now, row["id"]))
            if identity:
                return jsonify(**lab, now=now, name=email, provider=provider,
                               guest_only=False, persistent=False)
            response = jsonify(**lab, now=now, name=row["name"], guest_only=app.config["GUEST_ONLY"])
            if token != request.cookies.get("zt"):
                response.set_cookie("zt", token, secure=app.config["SECURE"], httponly=True,
                                    samesite="Strict", max_age=TTL)
            return response
    finally:
        db.close()


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.getenv("PORT", "5089")), debug=False)
