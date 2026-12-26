"""Run with python -m unittest -v. No network or external test accounts."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, Mock

from app import app
import cloud
from engine import DEFAULT, MAX_HISTORY, new_lab, record, simulate

HEADERS = {"X-Zero-Trace": "lab"}


class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.lab = new_lab(0, seed=False)

    def attempt(self, t, success=False):
        return record(self.lab, t, "manual", "demo", "Singapore", success, None)["status"]

    def test_lock_is_fixed_and_expires(self):
        outcomes = [self.attempt(t) for t in range(5)]
        self.assertEqual(outcomes, ["Failed", "Failed", "Suspicious", "Suspicious", "Blocked"])
        self.assertEqual(self.attempt(63, True), "Blocked")
        self.assertEqual(self.attempt(64, True), "Allowed")

    def test_window_boundary(self):
        self.attempt(0)
        self.attempt(1)
        self.assertEqual(self.attempt(300), "Failed")
        self.assertEqual(len(self.lab["failures"]["Account / demo"]), 2)

    def test_success_clears_account_failures(self):
        for t in range(4):
            self.attempt(t)
        self.assertEqual(self.attempt(5, True), "Allowed")
        self.assertEqual(self.attempt(6), "Failed")

    def test_sequential_scenarios_have_distinct_scopes(self):
        simulate(self.lab, "burst", 100)
        simulate(self.lab, "spray", 101)
        self.assertEqual(self.lab["locks"], {"Account / maya": 160, "Source / 192.0.2.17": 161})
        self.assertEqual(self.lab["events"][-1]["status"], "Blocked")
        self.assertEqual(self.attempt(102, True), "Allowed")

    def test_location_policy(self):
        simulate(self.lab, "travel", 40)
        self.assertEqual(self.lab["events"][-1]["status"], "Suspicious")
        self.lab["policy"]["locations"] = False
        simulate(self.lab, "travel", 42)
        self.assertEqual(self.lab["events"][-1]["status"], "Allowed")

    def test_history_cap(self):
        for t in range(MAX_HISTORY + 2):
            self.attempt(t, True)
        self.assertEqual(len(self.lab["events"]), MAX_HISTORY)
        self.assertEqual(self.lab["events"][0]["time"], 2)

    def test_seeded_history_starts_clean(self):
        lab = new_lab(100000)
        self.assertTrue(all(e["sample"] for e in lab["events"]))
        self.assertEqual(lab["failures"], {})
        self.assertEqual(lab["locks"], {})
        self.assertEqual({e["status"] for e in lab["events"]},
                         {"Allowed", "Suspicious", "Blocked", "Failed"})


class ApiTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.config = patch.dict(app.config, DATABASE=str(Path(folder.name) / "test.db"),
                                 TESTING=True, SECURE=False, GUEST_ONLY=False,
                                 FIREBASE=None, FIRESTORE=False)
        self.config.start()
        self.addCleanup(self.config.stop)
        self.c = app.test_client()
        response = self.state()
        self.assertIn("HttpOnly", response.headers["Set-Cookie"])
        self.assertIn("SameSite=Strict", response.headers["Set-Cookie"])

    def state(self):
        return self.c.get("/api/state", headers=HEADERS)

    def post(self, action, **values):
        return self.c.post("/api/" + action, json=values, headers=HEADERS)

    def test_local_assets(self):
        for url in ["/", "/static/theme.css", "/static/main.js", "/static/map.js",
                    "/static/icons.js", "/static/mark.svg"]:
            with self.c.get(url) as response:
                self.assertEqual(response.status_code, 200)
                self.assertIn("nosniff", response.headers["X-Content-Type-Options"])

    def test_hosted_guest_mode(self):
        with patch.dict(app.config, GUEST_ONLY=True, SECURE=True):
            self.assertTrue(self.c.get("/health").get_json()["guest_only"])
            self.assertTrue(self.state().get_json()["guest_only"])
            for operation in ("register", "signin", "signout"):
                self.assertEqual(self.post(operation).status_code, 403)
            self.assertEqual(self.post("run", scenario="burst").status_code, 200)
            new = app.test_client().get("/api/state", headers=HEADERS, base_url="https://localhost")
            self.assertIn("Secure", new.headers["Set-Cookie"])

    def test_session_isolation_and_unlock(self):
        result = self.post("run", scenario="burst").get_json()
        key = next(iter(result["locks"]))
        other = app.test_client().get("/api/state", headers=HEADERS).get_json()
        self.assertFalse(other["locks"])
        self.assertIn(key, self.state().get_json()["locks"])
        self.assertFalse(self.post("unlock", key=key).get_json()["locks"])

    def test_invalid_input(self):
        self.assertEqual(self.c.post("/api/run", json={}).status_code, 403)
        self.assertEqual(self.c.post("/api/run", headers={**HEADERS, "Sec-Fetch-Site": "cross-site"},
                                     json={"scenario": "burst"}).status_code, 403)
        self.assertEqual(self.post("policy", policy={**DEFAULT, "limit": 0}).status_code, 400)
        self.assertEqual(self.post("run", scenario="unknown").status_code, 400)
        self.assertEqual(self.post("manual", valid="false").status_code, 400)

    def test_saved_rules_and_reset(self):
        rules = {**DEFAULT, "limit": 3, "duration": 30}
        self.post("policy", policy=rules)
        for _ in range(3):
            response = self.post("manual", valid=False)
        self.assertEqual(response.get_json()["events"][-1]["status"], "Blocked")
        self.assertEqual(self.post("manual", valid=True).get_json()["events"][-1]["status"], "Blocked")
        cleared = self.post("reset", seed=False).get_json()
        self.assertFalse(cleared["events"])
        self.assertFalse(cleared["locks"])
        self.assertEqual(cleared["policy"], rules)

    def test_profile_reopens_with_rotated_session(self):
        creds = {"name": "test_profile", "password": "local-fixture-only"}
        cookie = self.c.get_cookie("zt").value
        self.post("reset", seed=False)
        registered = self.post("register", **creds)
        self.assertEqual(registered.status_code, 200)
        self.assertNotIn(creds["password"], registered.text)
        self.assertNotEqual(cookie, self.c.get_cookie("zt").value)
        self.assertIsNone(self.post("signout").get_json()["name"])
        saved = self.post("signin", **creds).get_json()
        self.assertEqual(saved["name"], creds["name"])
        self.assertEqual(saved["events"], [])

    def test_profile_throttle_independent_of_demo(self):
        for _ in range(5):
            self.assertEqual(self.post("signin", name="fixture", password="local-test-only").status_code, 401)
        self.post("reset", seed=False)
        self.assertEqual(self.post("signin", name="fixture", password="local-test-only").status_code, 429)


class FirebaseTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.project = "test-zt-lab"
        firebase = dict(projectId=self.project, authDomain=self.project + ".firebaseapp.com",
                        appId="example", apiKey="example")
        config = patch.dict(app.config, TESTING=True, SECURE=False, GUEST_ONLY=True,
                            FIREBASE=firebase, FIRESTORE=False, DATABASE=str(Path(temp.name) / "test.db"))
        config.start()
        self.addCleanup(config.stop)
        self.c = app.test_client()
        self.auth = {**HEADERS, "Authorization": "Bearer fixture"}

    def test_only_verified_project_identities(self):
        claims = {"aud": self.project, "iss": "https://securetoken.google.com/" + self.project,
                  "sub": "abc", "firebase": {"sign_in_provider": "google.com"},
                  "email_verified": True, "email": "lab@example.org"}
        self.assertEqual(cloud.identity(claims, self.project)[0], "abc")
        for invalid in ({"sub": "../other"}, {"aud": "wrong"}, {"iss": "other"},
                        {"email_verified": False}, {"firebase": {"sign_in_provider": "anonymous"}}):
            with self.assertRaises(cloud.CloudError):
                cloud.identity({**claims, **invalid}, self.project)

    @patch("cloud.verify")
    def test_guest_and_accounts_do_not_share_state(self, verify):
        verify.return_value = ("userA", "alpha@example.org", "google.com")
        result = self.c.post("/api/run", json={"scenario": "burst"}, headers=self.auth)
        self.assertIn("Account / maya", result.json["locks"])
        self.assertNotIn("Set-Cookie", result.headers)
        self.assertEqual(self.c.get("/api/state", headers=HEADERS).json["locks"], {})
        verify.return_value = ("userB", "beta@example.org", "password")
        self.assertEqual(self.c.get("/api/state", headers=self.auth).json["locks"], {})
        verify.side_effect = cloud.CloudError("Invalid token.", 401)
        self.assertEqual(self.c.get("/api/state", headers=self.auth).status_code, 401)

    @patch.dict("os.environ", ZERO_LAB_KEY="test-fixture-" * 4)
    @patch("requests.patch")
    @patch("requests.get")
    def test_user_bound_snapshots_and_conflicts(self, read, write):
        read.return_value = Mock(status_code=404)
        write.return_value = Mock(status_code=200)
        def open_lab(user, action="state"):
            return cloud.firestore("fixture", self.project, user, action, {"valid": True},
                                   lambda *args: None)
        initial = open_lab("owner")
        saved = write.call_args.kwargs["json"]
        self.assertEqual(write.call_args.kwargs["params"], {"currentDocument.exists": "false"})
        read.return_value.status_code = 200
        read.return_value.json.return_value = {**saved, "updateTime": "version-1"}
        self.assertEqual(open_lab("owner")["events"], initial["events"])
        with self.assertRaises(cloud.CloudError):
            open_lab("other")
        write.return_value = Mock(status_code=409)
        with self.assertRaises(cloud.CloudError) as conflict:
            open_lab("owner", "manual")
        self.assertEqual(conflict.exception.status, 409)

    def test_config_and_guest_protection(self):
        conf = self.c.get("/auth-config")
        self.assertEqual(conf.json["firebase"]["projectId"], self.project)
        self.assertNotIn("ZERO_LAB_KEY", conf.text)
        self.assertIn("www.gstatic.com", conf.headers["Content-Security-Policy"])
        self.assertEqual(self.c.post("/api/signin", json={}, headers=HEADERS).status_code, 403)


if __name__ == "__main__":
    unittest.main()
