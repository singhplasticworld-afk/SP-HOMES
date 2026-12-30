"""Read-only Android preview artifact/config and live mobile authentication verification."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import zipfile

import pytest
import requests

ROOT = Path(__file__).resolve().parents[2]
BASE = os.environ['preview_endpoint'].rstrip('/')
BUILD_FILE = ROOT / 'test_reports/eas_build_iter38.json'
APK = Path('/tmp/sp-homes-360-android-review.apk')
EXPECTED_SHA = '6def344798eff4161cbfadd0610eef5f3892c260e315f48c793f861c465a793f'


@pytest.fixture(scope='module')
def build():
    metadata = json.loads(BUILD_FILE.read_text())
    # Do not retain expiring, signed cloud-log URLs in test evidence.
    metadata.pop('logFileUrls', None)
    BUILD_FILE.write_text(json.dumps(metadata, indent=2) + '\n')
    return metadata


def test_finished_internal_android_build(build):
    assert (build['id'], build['status'], build['platform'], build['distribution']) == (
        'fb1c9864-e712-4829-b5cf-d88d0ac4e0ba', 'FINISHED', 'ANDROID', 'INTERNAL')
    assert build['app']['id'] == '23dfb561-933f-4921-b567-23e4ba0e99ea'
    assert build['sdkVersion'] == '54.0.0'
    assert build['appIdentifier'] == 'com.sachinplastics.sphomes360'


@pytest.fixture(scope='module')
def downloaded_apk(build):
    url = build['artifacts']['applicationArchiveUrl']
    assert url.startswith('https://')
    with requests.get(url, timeout=120, stream=True) as response:
        assert response.status_code == 200
        assert response.url.startswith('https://')
        with APK.open('wb') as target:
            for chunk in response.iter_content(1024 * 1024):
                target.write(chunk)
    return APK


def test_download_size_and_sha256(downloaded_apk):
    assert downloaded_apk.stat().st_size == 60849567
    assert hashlib.file_digest(downloaded_apk.open('rb'), 'sha256').hexdigest() == EXPECTED_SHA


def test_apk_zip_manifest_and_embedded_backend(downloaded_apk):
    with zipfile.ZipFile(downloaded_apk) as apk:
        assert apk.testzip() is None
        manifest = apk.read('AndroidManifest.xml')
        assert manifest[:4] == b'\x03\x00\x08\x00'  # Binary Android XML header.
        package = 'com.sachinplastics.sphomes360'
        assert package.encode() in manifest or package.encode('utf-16le') in manifest
        bundle = apk.read('assets/index.android.bundle')
        assert len(bundle) > 100000
        assert BASE.encode() in bundle, 'APK does not contain current configured backend origin'
        assert b'login-role-' in bundle
        assert b'EMERGENT_STORAGE_KEY' not in bundle


def test_build_configuration_injects_environment_only():
    config = json.loads((ROOT / 'mobile/app.json').read_text())['expo']
    assert 'backendUrl' not in config.get('extra', {})
    result = subprocess.run(['node', '-e',
        "const c=require('./app.config.js')({config:require('./app.json').expo});console.log(JSON.stringify(c))"],
        cwd=ROOT / 'mobile', env={**os.environ, 'EXPO_PUBLIC_BACKEND_URL': BASE},
        capture_output=True, text=True, check=True)
    resolved = json.loads(result.stdout)
    assert resolved['extra']['backendUrl'] == BASE
    assert resolved['extra']['eas']['projectId'] == '23dfb561-933f-4921-b567-23e4ba0e99ea'
    assert json.loads((ROOT / 'mobile/eas.json').read_text())['build']['preview']['android']['buildType'] == 'apk'


def test_public_mobile_auth_requires_session():
    response = requests.get(BASE + '/api/mobile/auth', timeout=60)
    assert response.status_code == 401
    assert isinstance(response.json().get('error'), str)
    assert response.json()['error']


def test_live_admin_read_only_login_and_logout():
    text = (ROOT / 'memory/test_credentials.md').read_text()
    username = re.search(r'- Username: (.+)', text).group(1).strip()
    password = re.search(r'- Password: (.+)', text).group(1).strip()
    login = requests.post(BASE + '/api/mobile/auth', json={
        'action': 'login', 'realm': 'admin', 'username': username, 'password': password}, timeout=60)
    assert login.status_code == 200, f'Login status {login.status_code}; response omitted to protect session'
    session = login.json()
    token = session['token']
    headers = {'Authorization': 'Bearer ' + token, 'X-SP-Mobile-Realm': 'admin'}
    try:
        assert session['realm'] == 'admin'
        assert session['account']['username'] == username
        assert re.fullmatch('[a-f0-9]{64}', token)
        cookie_names = [cookie.name for cookie in login.cookies]
        assert all(name.startswith('__cf') for name in cookie_names), 'Unexpected application session cookie'
        current = requests.get(BASE + '/api/mobile/auth', headers=headers, timeout=60)
        assert current.status_code == 200
        assert current.json()['account']['username'] == username
        before = requests.get(BASE + '/api/mobile/state', headers=headers, timeout=60)
        assert before.status_code == 200
        assert isinstance(before.json()['state']['products'], list)
        after = requests.get(BASE + '/api/mobile/state', headers=headers, timeout=60)
        assert after.status_code == 200
        assert before.json() == after.json(), 'Business snapshot changed during read-only check'
    finally:
        logout = requests.post(BASE + '/api/mobile/auth', headers=headers,
                               json={'action': 'logout'}, timeout=60)
        assert logout.status_code == 200
        revoked = requests.get(BASE + '/api/mobile/auth', headers=headers, timeout=60)
        assert revoked.status_code == 401