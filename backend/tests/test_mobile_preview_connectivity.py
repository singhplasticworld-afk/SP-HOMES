"""Read-only supervised Expo preview, native bundles, QR images and backend connectivity."""
import os
import pathlib
import re
from urllib.parse import urlencode, urlsplit

import pytest
import requests

MOBILE = os.environ['MOBILE_REVIEW_URL'].rstrip('/')


@pytest.fixture(scope='module')
def backend():
    text = pathlib.Path('/etc/supervisor/conf.d/supervisord.conf').read_text()
    section = text.split('[program:expo]', 1)[1].split('\n[', 1)[0]
    match = re.search(r'EXPO_PACKAGER_PROXY_URL="(https://[^"\s]+)"', section)
    assert match, 'Supervisor must provide the current backend origin'
    return match.group(1).rstrip('/')


@pytest.fixture(scope='module', params=['android', 'ios'])
def manifest(request):
    response = requests.get(MOBILE + '/', headers={
        'Accept': 'application/expo+json', 'Expo-Platform': request.param}, timeout=90)
    assert response.status_code == 200
    assert 'json' in response.headers.get('content-type', '')
    return response.json()


def test_web_login_document():
    response = requests.get(MOBILE + '/', timeout=60)
    assert response.status_code == 200
    assert '<html' in response.text.lower()
    assert 'ERR_NGROK_3200' not in response.text


def test_native_manifest_sdk_and_backend(manifest, backend):
    config = manifest['extra']['expoClient']
    assert config['sdkVersion'] == '54.0.0'
    assert config['extra']['backendUrl'].rstrip('/') == backend


def test_native_launch_bundle(manifest):
    url = manifest['launchAsset']['url']
    assert urlsplit(url).hostname == urlsplit(MOBILE).hostname
    response = requests.get(url, timeout=120)
    assert response.status_code == 200
    assert 'javascript' in response.headers.get('content-type', '').lower()
    assert len(response.content) > 10000


def test_mobile_auth_anonymous(backend):
    response = requests.get(backend + '/api/mobile/auth', headers={'Origin': MOBILE}, timeout=60)
    assert response.status_code == 401
    assert response.json() == {'error': 'Session expired. Sign in again.'}


def test_exact_tunnel_preflight(backend):
    response = requests.options(backend + '/api/mobile/auth', headers={
        'Origin': MOBILE, 'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,authorization,x-sp-mobile-realm'}, timeout=60)
    assert response.status_code == 204
    assert response.content == b''
    assert response.headers.get('Access-Control-Allow-Origin') == '*'
    assert 'authorization' in response.headers.get('Access-Control-Allow-Headers', '').lower()


def test_existing_erp_document(backend):
    response = requests.get(backend + '/', timeout=60)
    assert response.status_code == 200
    assert '<html' in response.text.lower()


@pytest.mark.parametrize('scheme', ['https', 'exp'])
def test_qr_png(scheme):
    data = scheme + '://' + urlsplit(MOBILE).netloc
    url = os.environ['QR_SERVICE_URL'] + '?' + urlencode({'size': '320x320', 'margin': 12, 'data': data})
    response = requests.get(url, timeout=60)
    assert response.status_code == 200
    assert response.headers.get('content-type', '').split(';')[0] == 'image/png'
    assert response.content.startswith(b'\x89PNG\r\n\x1a\n')


def test_preview_supervision_configuration():
    config = pathlib.Path('/etc/supervisor/conf.d/sp-homes-mobile-preview.conf').read_text()
    for expected in ('autostart=true', 'autorestart=true', 'stopasgroup=true', 'killasgroup=true'):
        assert expected in config
    launcher = pathlib.Path('/app/scripts/start-mobile-preview.sh').read_text()
    assert 'exec /app/mobile/node_modules/.bin/expo start --web --tunnel --port 8084' in launcher
    assert 'export EXPO_PUBLIC_BACKEND_URL="$origin"' in launcher