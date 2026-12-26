# ZERO TRACE

An interactive login security lab built with Python, Flask, SQLite and native JavaScript modules. The dashboard, charts, icons and canvas map run locally. No API keys, Firebase project, Node build or external assets are required.

## Start on Windows

1. Install Python 3.10 or later if needed. Extract the ZIP into a writable folder.
2. Double-click **Start-Zero-Trace.cmd**. It uses an existing Flask 3 installation when available. Otherwise it creates a local virtual environment and installs the dependencies. The first install needs internet.
3. Keep the terminal open. The launcher opens [the local lab](http://127.0.0.1:5089/). Press Ctrl+C in the terminal to stop it.

For a clean environment, open PowerShell in the folder containing app.py.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app.py
```

Open http://127.0.0.1:5089/ in a modern browser. Opening the HTML file directly skips the backend. If that port is busy, run `$env:PORT = "5090"` before starting and use port 5090.

On macOS or Linux, use `python3 -m venv .venv`, then `.venv/bin/python -m pip install -r requirements.txt` and `.venv/bin/python app.py`.

## Two-minute presentation

1. **Overview** opens with synthetic sample history. The four numbers show total attempts and three distinct outcomes. Allowed attempts are the remainder. Choose a time range or select a number to filter the log. Each sparkline divides the selected interval into 32 bins.
2. Run **Brute force**. At the default settings the first two failures are logged, the next two are flagged, and the fifth locks Maya's demo account. The sixth event represents a valid login while the lock is active. The server rejects it.
3. In **Simulator**, inspect the countdown. Test the separate demo account using Failed login and Valid login. A valid attempt after expiry clears its account failure counter. Use Unlock to end a lock early.
4. Run **Password spraying**. Failures on different fictional accounts share one synthetic source. The source lock affects other demo users from that address.
5. Run **Unusual location**. Alex signs in from London and then Tokyo. Open **Policies**, disable the location check, save and run that scenario again. Compare the final decisions. Re-enable the check when finished.
6. Open **Event log**, select an event and inspect the reason. Replay shows the recorded decisions without adding events. Export CSV downloads all matching rows, including those on other pages. Timestamps in the interface use local time and the CSV uses UTC.
7. In **Policies**, restore sample history or clear it for a fresh demonstration. Both actions retain your rules.

All scenarios evaluate fictional outcomes locally on the server. The lab accepts no target URLs, password lists or real targets. The schematic map uses fictional locations and example IPs. Its lines point to a fictional server in Bengaluru. Hover or tap for counts, zoom with the map buttons and drag while zoomed. The highest priority outcome determines each city's color.

## How it works

| File | Responsibility |
| --- | --- |
| app.py | Flask routes, request checks, SQLite transactions, optional profile authentication and session cookies |
| engine.py | Rolling windows, distinct-account counting, risk decisions, timed locks and synthetic events |
| static/main.js | Dashboard, scenario replay, manual demo, policy editor, log search, pagination and CSV |
| static/map.js | Original schematic world map and interaction logic |
| static/theme.css | Responsive layouts, compact mobile event list and reduced motion |
| static/icons.js and static/mark.svg | Locally drawn icons and logo |
| test_lab.py | Policy and API tests with temporary databases |

The web UI sends same-origin JSON requests to Flask. A random session cookie selects a private lab. Each update reads and writes its state within one SQLite transaction. The server evaluates the current time, active locks and failure counters before returning a decision. The browser displays that decision and the countdown. Requests during a lock leave its end time unchanged. A new location in less than ten minutes is a demonstration heuristic that can produce false positives.

**Guest mode** works without registration. Guest sessions last seven days. Use the profile icon to create a nickname and password to keep a lab on the same server. Signing in opens that profile's saved lab and replaces the current guest session. Each lab owner can edit only their own simulation rules and locks. No global admin account is shipped.

**Profile logins** are independent of the simulation. Werkzeug hashes profile passwords. Sessions rotate at login and logout. A separate server-side throttle applies to failed profile sign-ins. Profile credentials never appear in the simulation log. The demo has no password recovery, email verification or multifactor authentication. Use a unique test password.

**Storage** defaults to instance/lab.db. Each lab retains up to 600 events. Guest data is cleaned up on subsequent requests after inactivity. Profile data persists in the server database. A clean installation creates a new database automatically.

## Tests

```powershell
python -m unittest -v
```

Run with the same Python environment used to install Flask. The suite checks the lock threshold, expiry boundary, distinct sources, recovery, isolation, profiles, input validation, reset and retention. For manual UI checks, try a narrow phone, tablet and desktop. Open the map, run each scenario, filter the log, inspect CSV and verify that an active lock survives a page reload.

## Firebase sign-in

The server can enable Google and verified email accounts alongside guest labs. Without Firebase settings the original local profile mode and hosted guest mode still work. Install requirements.txt before enabling Firebase.

1. Create a dedicated Firebase project on Spark and register a web app. Enable Authentication with Google and Email/Password. Set a support email for Google. Under Authentication settings add the exact deployment hostname to Authorized domains, for example `zero-trace-lab.onrender.com`. For local testing add `localhost` and use that hostname.
2. Copy the web app's projectId, appId and apiKey to the server environment variables `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID` and `FIREBASE_API_KEY`. These are browser configuration values. Never provide a service account key or OAuth client secret. Set `ZERO_HTTPS=1` only on the HTTPS deployment. Leave `ZERO_GUEST_ONLY=1` on the public service to disable legacy passwords if Firebase is unconfigured.
3. For permanent lab history create the default Firestore database in production mode. Review firestore.rules before applying it to the dedicated project with `firebase deploy --only firestore:rules --project YOUR_PROJECT_ID`. Never replace an unrelated project's rules. Each verified user can read and update only their own lab document.
4. Set `ZERO_FIRESTORE=1` and a stable private `ZERO_LAB_KEY` with at least 32 random bytes in your hosting environment once the database and rules are ready. Keep this server secret out of Git, client code and chat. Losing it invalidates existing snapshots. When Firestore is off, Firebase identities persist but SQLite lab history can reset on free hosting.
5. Check /health and test Google, sign-out, verified email registration, password reset and a second account. Signed-in labs are separate from the guest session. The Firebase Web SDK uses session persistence. Flask validates the ID token and project, then uses the verified UID for lab access. No Firebase passwords are sent to Flask.

The simulation uses fictional data only. Firebase handles real sign-in failures and abuse protection independently. The event log shows simulated activity, never Google credentials or login attempts.

## Hosting notes

[Deploy a free guest demo on Render](https://render.com/deploy?repo=https://github.com/haveesh2599/ZERO-TRACE)

The included Blueprint sets ZERO_GUEST_ONLY=1 and ZERO_HTTPS=1. It disables profile creation and login on the public demo. Each visitor has a separate temporary lab. Download the CSV before leaving because a restart, redeploy or spin-down clears SQLite storage on the free plan. See [Render free service limits](https://render.com/docs/free). The health endpoint is /health.

The Python app serves both the site and API. For a small hosted demo use a Python web service with a writable, persistent disk and one application instance. Set ZERO_DB to a private database path on that disk, outside static. Configure HTTPS and set ZERO_HTTPS=1 for secure cookies. Leave ZERO_HTTPS unset for local HTTP.

Example start command on a Linux host with PORT supplied by the host and HTTPS terminated by its proxy.

```sh
waitress-serve --listen=0.0.0.0:$PORT app:app
```

Use a trusted proxy configuration, rate and resource limits, and a retention policy before opening registration to the public. SQLite serializes writes. The default configuration is intended for a small classroom demo. A static-only host cannot run the API. Never commit the database, virtual environment or credentials.

## Short viva answers

**What is the main idea?** The program teaches login protection by applying detection rules to synthetic sign-in outcomes and showing why each was allowed, flagged or blocked.

**What is the difference between account and source locks?** The first protects one account. The second stops further demo logins from a source that failed across many accounts.

**Why use a rolling window?** Old failures expire, so a typing mistake from hours ago does not count toward the current threshold.

**Is this machine learning?** The detector is rule-based. Every decision has an explanation and the thresholds can be tested directly.

**Why SQLite?** The lab needs persistent state and atomic updates on one server. SQLite provides both with no separate cloud account.
