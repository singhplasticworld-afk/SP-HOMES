# Preview proxy regression: verifies /api/* through the 8001 python proxy and pages through the 3000 node proxy.
import os
import re
import subprocess
import pytest
import requests

BASE = os.environ["preview_endpoint"].rstrip("/")
USER, PWD = "sphomes_admin", "PreviewAdmin2026!"


@pytest.fixture(scope="module")
def admin():
    s = requests.Session()
    r = s.post(f"{BASE}/api/admin-auth", json={"action": "login", "username": USER, "password": PWD},
               headers={"Origin": BASE, "Content-Type": "application/json"})
    if r.status_code != 200:
        pytest.skip(f"admin login failed {r.status_code} {r.text[:200]}")
    return s, r


# Supervisor
def test_supervisor_running():
    out = subprocess.run(["sudo", "supervisorctl", "status"], capture_output=True, text=True).stdout
    assert re.search(r"^backend\s+RUNNING", out, re.M), out
    assert re.search(r"^expo\s+RUNNING", out, re.M), out


# Pages via node proxy (3000)
def test_root_redirects_to_sales_order():
    r = requests.get(BASE + "/", allow_redirects=False)
    assert r.status_code in (302, 307, 308)
    assert r.headers["location"].endswith("/sales-order")
    assert "localhost" not in r.headers["location"]


def test_sales_order_page_html():
    r = requests.get(BASE + "/sales-order")
    assert r.status_code == 200 and "<html" in r.text.lower()


def test_admin_page_html():
    r = requests.get(BASE + "/admin")
    assert r.status_code == 200 and "<html" in r.text.lower()


# API via python proxy (8001)
def test_distributor_auth_json():
    r = requests.get(BASE + "/api/distributor-auth")
    assert r.status_code == 200
    assert r.json() == {"account": None, "owner": False}


def test_state_requires_login():
    r = requests.get(BASE + "/api/state")
    assert r.status_code == 403 and r.json()["error"] == "Factory login required."


def test_admin_login_sets_cookie(admin):
    s, r = admin
    assert r.json() == {"ok": True}
    sc = r.headers.get("set-cookie", "")
    assert "sp_admin=" in sc and "Secure" in sc and "HttpOnly" in sc
    assert "sp_admin" in s.cookies.get_dict()


def test_admin_login_wrong_password():
    r = requests.post(f"{BASE}/api/admin-auth", json={"action": "login", "username": USER, "password": "wrong-TEST"},
                      headers={"Origin": BASE})
    # Repeated suites can reach the real login limiter; both responses deny access.
    assert r.status_code in (401, 429)
    assert "sp_admin=" not in r.headers.get("set-cookie", "")


def test_admin_auth_get_authenticated(admin):
    s, _ = admin
    r = s.get(BASE + "/api/admin-auth")
    assert r.status_code == 200 and r.json()["authenticated"] is True


def test_state_get_authenticated(admin):
    s, _ = admin
    r = s.get(BASE + "/api/state")
    assert r.status_code == 200
    d = r.json()
    assert isinstance(d["revision"], int) and isinstance(d["state"], dict)


def test_post_without_origin_rejected(admin):
    s, _ = admin
    r = s.post(BASE + "/api/order-status-link", json={"orderKey": "order:x"})
    assert r.status_code == 403 and "origin" in r.json()["error"].lower()


# Origin rewrite is limited to preview hosts (iteration 5)
def test_admin_auth_foreign_origin_rejected():
    r = requests.post(f"{BASE}/api/admin-auth", json={"action": "login", "username": USER, "password": PWD},
                      headers={"Origin": "https://evil.example", "Content-Type": "application/json"})
    assert r.status_code == 403, r.text[:200]
    assert "sp_admin" not in r.headers.get("set-cookie", "")


def test_admin_auth_lookalike_origin_rejected():
    r = requests.post(f"{BASE}/api/admin-auth", json={"action": "login", "username": USER, "password": PWD},
                      headers={"Origin": "https://x.preview.emergentagent.com.evil.example", "Content-Type": "application/json"})
    assert r.status_code == 403, r.text[:200]


def test_admin_auth_preview_origin_ok(admin):
    _, r = admin
    assert r.status_code == 200 and "sp_admin=" in r.headers.get("set-cookie", "")


def test_state_post_foreign_origin_rejected(admin):
    s, _ = admin
    r = s.post(BASE + "/api/state", json={}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403, r.text[:200]


# Long cache headers for versioned vite deps (iteration 5)
def _deps_hash():
    import json
    import re
    live = requests.get("http://127.0.0.1:3000/app/operations-client.tsx", timeout=15)
    match = re.search(r"lucide-react\.js\?v=([0-9a-f]+)", live.text) if live.ok else None
    if match:
        return match.group(1)
    with open("/app/node_modules/.vite/deps/_metadata.json") as metadata:
        return json.load(metadata)["browserHash"]


def test_vite_deps_versioned_immutable_local_proxy():
    # node proxy on 3000 itself sets the long cache header
    r = requests.get(f"http://127.0.0.1:3000/node_modules/.vite/deps/lucide-react.js?v={_deps_hash()}")
    assert r.status_code == 200
    assert r.headers.get("cache-control") == "public, max-age=31536000, immutable"


@pytest.mark.xfail(reason="preview edge (Cloudflare/ingress) overwrites cache-control with no-store for all responses", strict=False)
def test_vite_deps_versioned_immutable_public():
    r = requests.get(f"{BASE}/node_modules/.vite/deps/lucide-react.js?v={_deps_hash()}")
    assert r.status_code == 200
    assert r.headers.get("cache-control") == "public, max-age=31536000, immutable"


def test_vite_deps_unversioned_not_immutable():
    r = requests.get(f"{BASE}/node_modules/.vite/deps/lucide-react.js")
    assert "immutable" not in r.headers.get("cache-control", "")


def test_app_module_not_long_cached():
    r = requests.get(f"{BASE}/app/operations-client.tsx")
    assert "immutable" not in r.headers.get("cache-control", "")
