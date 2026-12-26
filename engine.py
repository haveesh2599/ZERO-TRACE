"""Login policy for synthetic events. All times are UTC epoch seconds."""
from random import Random
from secrets import token_hex

DEFAULT = {"limit": 5, "window": 300, "duration": 60, "locations": True}
OPTIONS = {"limit": [3, 4, 5, 6, 7, 8], "window": [60, 300, 600],
           "duration": [30, 60, 120, 300]}
CITIES = ["Seattle", "London", "Tokyo", "São Paulo", "Lagos", "Singapore",
          "Sydney", "Frankfurt", "Toronto", "Cape Town", "Seoul", "Mumbai"]
NAMES = ["maya", "noah", "aria", "leo", "zoe", "sam", "akira", "luca"]
SCENARIOS = ("burst", "spray", "travel")
MAX_HISTORY = 600


def cleanup(lab, now):
    for key, expiry in list(lab["locks"].items()):
        if expiry <= now:
            del lab["locks"][key]
    cutoff = now - lab["policy"]["window"]
    for key, values in list(lab["failures"].items()):
        fresh = [v for v in values if v[0] > cutoff]
        if fresh:
            lab["failures"][key] = fresh
        else:
            del lab["failures"][key]


def record(lab, now, scenario, name, city, valid, run, sample=False):
    """Consume an outcome, never a password, network address or external target."""
    cleanup(lab, now)
    p, locks, failures = lab["policy"], lab["locks"], lab["failures"]
    address = f"192.0.2.{CITIES.index(city) + 10}"
    account, source = "Account / " + name, "Source / " + address
    locked = next((k for k in (account, source) if k in locks), None)
    risk, rule = "Low", "Login accepted"
    if locked:
        status, risk, rule = "Blocked", "High", "Active lockout"
        why = f"{locked} is locked. The new attempt was rejected without extending the timer."
    elif not valid:
        failures.setdefault(account, []).append([now, address])
        failures.setdefault(source, []).append([now, name])
        n = len(failures[account])
        users = len(set(v[1] for v in failures[source]))
        status, rule = "Failed", "Invalid login"
        why = f"{n} of {p['limit']} failed attempts for {name} in the current window."
        if users >= p["limit"] or n >= p["limit"]:
            locked = source if users >= p["limit"] else account
            locks[locked] = now + p["duration"]
            failures.pop(locked, None)
            status, risk = "Blocked", "High"
            rule = "Source locked" if locked == source else "Account locked"
            reason = f"Failures across {users} accounts from this source" if locked == source else f"{n} failed attempts on this account"
            why = f"{reason} triggered a {p['duration']}-second lock."
        elif max(n, users) >= min(3, p["limit"] - 1):
            status, risk = "Suspicious", "Medium"
            rule = "Multiple accounts" if users > n else "Repeated failures"
            if users > n:
                why = f"This source has failed on {users} distinct accounts."
    elif p["locations"] and name in lab["last"] and lab["last"][name][0] != city and now - lab["last"][name][1] < 600:
        previous = lab["last"][name][0]
        status, risk, rule = "Suspicious", "Medium", "Location change"
        why = f"A sign-in from {previous} was followed by {city} within ten minutes. Hold for verification. A location change alone does not prove abuse."
    else:
        failures.pop(account, None)
        lab["last"][name] = [city, now]
        status = "Allowed"
        why = "The demo login passed the active checks. Its account failure counter was cleared."
    event = dict(id=token_hex(6), time=now, scenario=scenario, user=name, city=city,
                 ip=address, status=status, risk=risk, rule=rule, why=why, run=run, sample=sample)
    lab["events"].append(event)
    lab["events"] = lab["events"][-MAX_HISTORY:]
    return event


def simulate(lab, scenario, now, sample=False):
    """Replay a fixed set of synthetic facts through exactly the same policy."""
    run = token_hex(5)
    count = lab["policy"]["limit"]
    if scenario == "burst":
        data = [("maya", "Seattle", False)] * count + [("maya", "Seattle", True)]
    elif scenario == "spray":
        data = [(name, "Frankfurt", False) for name in (NAMES[1:] + ["jules"])[:count]]
        data += [("guest", "Frankfurt", True)]
    elif scenario == "travel":
        data = [("alex", "London", True), ("alex", "Tokyo", True)]
    else:
        raise ValueError("Unknown scenario")
    for name, city, valid in data:
        record(lab, now, scenario, name, city, valid, run, sample)
    return run


def new_lab(now, seed=True, policy=None):
    lab = dict(policy=dict(policy or DEFAULT), locks={}, failures={}, last={}, events=[])
    if seed:
        rng = Random(314)
        times = sorted(rng.sample(range(now - 86350, now - 700), 190)) + [now - 400, now - 38]
        for i, when in enumerate(times):
            if i in (12, 56, 95, 117, 170, 190):
                simulate(lab, "burst" if i % 2 == 0 else "spray", when, True)
            elif i in (42, 92, 165, 188):
                simulate(lab, "travel", when, True)
            else:
                city = rng.choice(CITIES)
                trusted = {"Sydney": "evie", "Lagos": "ayo", "Toronto": "kai", "Singapore": "li"}
                name = trusted.get(city, rng.choice(NAMES))
                record(lab, when, "login", name, city, city in trusted or rng.random() > .26, None, True)
        # Keep the example history, start live demonstrations with clean counters.
        lab.update(locks={}, failures={}, last={})
    return lab
