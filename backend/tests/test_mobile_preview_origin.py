"""Cross-site mobile web preview must not broaden the existing cookie-origin guard."""
import os
import requests

BASE = os.environ.get("PREVIEW_API_URL") or os.environ.get("preview_endpoint")
ORIGIN = "https://example-anonymous-8083.exp.direct"


def test_mobile_browser_preflight_only():
    assert BASE, "PREVIEW_API_URL or preview_endpoint is required"
    response = requests.options(
        BASE + "/api/mobile/auth",
        headers={"Origin": ORIGIN, "Access-Control-Request-Method": "POST",
                 "Access-Control-Request-Headers": "content-type,authorization,x-sp-mobile-realm"},
        timeout=20,
    )
    assert response.status_code == 204, response.text
    assert response.headers.get("access-control-allow-origin") == "*"
    assert "authorization" in response.headers.get("access-control-allow-headers", "").lower()


def test_mobile_anonymous_rejected_with_cors():
    assert BASE
    response = requests.get(BASE + "/api/mobile/state", headers={"Origin": ORIGIN}, timeout=20)
    assert response.status_code == 401, response.text
    assert response.headers.get("access-control-allow-origin") == "*"


def test_cookie_auth_still_rejects_foreign_origin():
    assert BASE
    preflight = requests.options(BASE + "/api/admin-auth", headers={
        "Origin": ORIGIN, "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type"}, timeout=20)
    assert preflight.status_code == 403, preflight.text
    assert preflight.headers.get("access-control-allow-origin") is None
    response = requests.post(BASE + "/api/admin-auth", headers={"Origin": ORIGIN,
        "Content-Type": "application/json"}, json={"action": "logout"}, timeout=20)
    assert response.status_code == 403, response.text
    assert response.text == "Forbidden"