import io
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import AsyncMock, patch

# Use isolated temp storage so tests never touch user data
_tmp = tempfile.mkdtemp(prefix="pvs_test_")
os.environ["PVS_STORAGE_DIR"] = _tmp
os.environ["PVS_DATABASE_URL"] = f"sqlite:///{Path(_tmp, 'test.db').as_posix()}"

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_and_diagnostics():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    d = client.get("/api/diagnostics")
    assert d.status_code == 200
    data = d.json()
    assert data["node_path"] is not None
    assert data["ffmpeg_path"] is not None
    assert data["remotion_ready"] is True


def test_project_scene_layer_keyframe_crud():
    # Create project
    p = client.post("/api/projects", json={
        "name": "Test SaaS Video",
        "product_name": "Acme SaaS",
        "category": "saas",
        "aspect_ratio": "16:9",
        "resolution": "720p",
        "fps": 30,
    }).json()
    pid = p["id"]

    # Duplicate & update
    dup = client.post(f"/api/projects/{pid}/duplicate").json()
    assert dup["id"] != pid
    assert client.patch(f"/api/projects/{pid}", json={"status": "active"}).json()["status"] == "active"

    # Scene CRUD & reorder
    s1 = client.post(f"/api/projects/{pid}/scenes", json={"name": "Hook", "duration_seconds": 3.0}).json()
    s2 = client.post(f"/api/projects/{pid}/scenes", json={"name": "CTA", "duration_seconds": 2.0}).json()
    reordered = client.post(f"/api/projects/{pid}/scenes/reorder", json={"ordered_ids": [s2["id"], s1["id"]]}).json()
    assert reordered[0]["id"] == s2["id"]

    # Layer CRUD & duplicate
    l1 = client.post(f"/api/scenes/{s1['id']}/layers", json={
        "name": "Headline",
        "layer_type": "text",
        "content": "Ship Faster",
        "x": 960, "y": 540, "width": 800, "height": 140,
        "start_time": 0, "end_time": 3.0,
    }).json()
    l2 = client.post(f"/api/layers/{l1['id']}/duplicate").json()
    assert l2["id"] != l1["id"]

    # Keyframe upsert & delete
    kf = client.post(f"/api/layers/{l1['id']}/keyframes", json={
        "property": "opacity", "timestamp": 0.0, "value": 0.0, "easing": "easeOut"
    }).json()
    kf2 = client.post(f"/api/layers/{l1['id']}/keyframes", json={
        "property": "opacity", "timestamp": 0.0, "value": 0.2, "easing": "linear"
    }).json()
    assert kf["id"] == kf2["id"] and kf2["value"] == 0.2
    assert client.delete(f"/api/keyframes/{kf['id']}").status_code == 204

    # Bundle fetch
    bundle = client.get(f"/api/projects/{pid}/bundle").json()
    assert bundle["project"]["id"] == pid
    assert len(bundle["scenes"]) == 2

    # Clean up
    assert client.delete(f"/api/projects/{dup['id']}").status_code == 204
    assert client.delete(f"/api/projects/{pid}").status_code == 204


def test_asset_upload_and_validation():
    p = client.post("/api/projects", json={"name": "Asset Test"}).json()
    pid = p["id"]

    # Reject executable
    bad = client.post(f"/api/projects/{pid}/assets", files={"file": ("evil.exe", b"MZ", "application/octet-stream")})
    assert bad.status_code == 415

    # Upload real PNG using Pillow
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (320, 180), (56, 189, 248)).save(buf, format="PNG")
    buf.seek(0)
    up = client.post(f"/api/projects/{pid}/assets", files={"file": ("banner.png", buf.read(), "image/png")})
    assert up.status_code == 201
    asset = up.json()
    assert asset["width"] == 320 and asset["height"] == 180
    assert client.get(f"/api/assets/{asset['id']}/file").status_code == 200
    assert client.get(f"/api/assets/{asset['id']}/thumbnail").status_code == 200
    assert client.patch(f"/api/assets/{asset['id']}", json={"display_name": "Hero Banner"}).json()["display_name"] == "Hero Banner"
    assert client.delete(f"/api/assets/{asset['id']}").status_code == 204
    client.delete(f"/api/projects/{pid}")


def test_subtitles_import_export():
    p = client.post("/api/projects", json={"name": "Sub Test"}).json()
    pid = p["id"]
    srt = "1\n00:00:00,000 --> 00:00:02,500\nWelcome to Product Video Studio\n\n2\n00:00:02,600 --> 00:00:05,000\nRender locally with Remotion\n"
    imp = client.post(f"/api/projects/{pid}/subtitles/import", files={"file": ("subs.srt", srt.encode(), "text/plain")})
    assert imp.status_code == 200
    assert len(imp.json()) == 2

    exp = client.get(f"/api/projects/{pid}/subtitles/export")
    assert exp.status_code == 200
    assert "Welcome to Product Video Studio" in exp.text
    client.delete(f"/api/projects/{pid}")


def test_templates_and_settings():
    tpls = client.get("/api/templates").json()
    assert len(tpls) >= 9
    applied = client.post(f"/api/templates/{tpls[0]['id']}/apply?project_name=FromTpl").json()
    assert applied["name"] == "FromTpl"
    bundle = client.get(f"/api/projects/{applied['id']}/bundle").json()
    assert len(bundle["scenes"]) >= 1
    client.delete(f"/api/projects/{applied['id']}")

    # Settings persistence + secret masking
    res = client.patch("/api/settings", json={"values": {"render_concurrency": 3}, "elevenlabs_api_key": "sk_test_1234567890"}).json()
    assert res["values"]["render_concurrency"] == 3
    assert res["elevenlabs_configured"] is True
    assert "1234567890" not in res["elevenlabs_key_masked"]


def test_elevenlabs_mocked_tts():
    p = client.post("/api/projects", json={"name": "TTS Test"}).json()
    pid = p["id"]
    with patch("app.services.elevenlabs_service.generate_speech", new=AsyncMock(return_value=b"ID3fakemp3bytes")):
        r = client.post(f"/api/projects/{pid}/elevenlabs/generate", json={
            "text": "Hello world",
            "voice_id": "voice_abc",
            "emotion": "excited",
            "add_to_timeline": True,
        })
        assert r.status_code == 200
        assert r.json()["audio_track"] is not None
    client.delete(f"/api/projects/{pid}")
