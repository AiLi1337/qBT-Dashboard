from __future__ import annotations

import json
import re
from dataclasses import replace

import pytest

import app.routers.auth as auth_router
import app.routers.pages as pages_router


def _inject_session(client):
    container = client.app.state.container
    session_context, signed_session = container.auth_service.login("admin", "password123")
    client.cookies.set(container.settings.session_cookie_name, signed_session)
    client.cookies.set(container.settings.csrf_cookie_name, session_context.session.csrf_token)
    return session_context.session.csrf_token


def _create_instance_via_api(client, csrf_token: str, name: str, port: int) -> int:
    created = client.post(
        "/api/v1/instances",
        headers={"X-CSRF-Token": csrf_token},
        json={
            "name": name,
            "base_url": f"http://127.0.0.1:{port}",
            "username": "admin",
            "password": "secret",
            "verify_tls": False,
            "enabled": True,
            "reannounce_enabled": True,
            "interval_minutes": 60,
            "request_timeout_seconds": 3,
        },
    )
    assert created.status_code == 201
    return created.json()["id"]


@pytest.fixture
def spa_shell(tmp_path, monkeypatch):
    """Ensure SPA index.html exists for page shell assertions even before frontend build."""
    if pages_router.SPA_INDEX_PATH.exists():
        return pages_router.SPA_INDEX_PATH
    fake_index = tmp_path / "index.html"
    fake_index.write_text(
        '<!doctype html><html lang="zh-CN"><head><title>qB</title></head>'
        '<body><div id="root"></div></body></html>',
        encoding="utf-8",
    )
    monkeypatch.setattr(pages_router, "SPA_INDEX_PATH", fake_index)
    return fake_index


def test_login_required_for_pages_and_api(client):
    page_response = client.get("/", follow_redirects=False)
    assert page_response.status_code == 303
    assert page_response.headers["location"] == "/login"

    api_response = client.get("/api/v1/instances")
    assert api_response.status_code == 401


def test_login_and_create_instance(client):
    login_response = client.post(
        "/auth/login",
        data={"username": "admin", "password": "password123"},
        follow_redirects=False,
    )
    assert login_response.status_code == 303
    csrf_cookie = client.cookies.get("qbpanel_csrf")

    response = client.post(
        "/api/v1/instances",
        headers={"X-CSRF-Token": csrf_cookie},
        json={
            "name": "qb-1",
            "base_url": "http://127.0.0.1:8080",
            "username": "admin",
            "password": "secret",
            "verify_tls": True,
            "enabled": True,
            "reannounce_enabled": True,
            "interval_minutes": 60,
            "request_timeout_seconds": 15,
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "qb-1"
    assert data["base_url"] == "http://127.0.0.1:8080"


def test_logout_clears_session(client):
    client.post(
        "/auth/login",
        data={"username": "admin", "password": "password123"},
        follow_redirects=False,
    )
    csrf_cookie = client.cookies.get("qbpanel_csrf")
    response = client.post("/auth/logout", headers={"X-CSRF-Token": csrf_cookie}, follow_redirects=False)
    assert response.status_code == 303
    assert response.headers["location"] == "/login"


def test_new_instance_defaults_verify_tls_false(client):
    client.post(
        "/auth/login",
        data={"username": "admin", "password": "password123"},
        follow_redirects=False,
    )
    csrf_cookie = client.cookies.get("qbpanel_csrf")
    response = client.post(
        "/api/v1/instances",
        headers={"X-CSRF-Token": csrf_cookie},
        json={
            "name": "qb-default-tls",
            "base_url": "http://127.0.0.1:18080",
            "username": "admin",
            "password": "secret",
            "enabled": True,
            "reannounce_enabled": True,
            "interval_minutes": 60,
            "request_timeout_seconds": 15,
        },
    )
    assert response.status_code == 201
    assert response.json()["verify_tls"] is False


def test_spa_pages_render_and_redirects(client, spa_shell):
    # 未登录访问 /login 渲染 SPA shell（unauthenticated bootstrap）
    login_page = client.get("/login")
    assert login_page.status_code == 200
    assert login_page.headers.get("cache-control") == "no-store"
    assert 'id="root"' in login_page.text
    assert "window.__APP_BOOTSTRAP__" in login_page.text

    # 登录后访问 /login 重定向到 /
    csrf_cookie = _inject_session(client)
    logged_in_login = client.get("/login", follow_redirects=False)
    assert logged_in_login.status_code == 303
    assert logged_in_login.headers["location"] == "/"

    instance_id = _create_instance_via_api(client, csrf_cookie, "qb-pages", 18081)

    for path in (
        "/",
        "/instances",
        "/runs",
        f"/instances/{instance_id}",
        f"/instances/{instance_id}/edit",
        f"/instances/{instance_id}/torrents/add",
    ):
        response = client.get(path)
        assert response.status_code == 200
        assert response.headers.get("cache-control") == "no-store"
        assert 'id="root"' in response.text
        assert "window.__APP_BOOTSTRAP__" in response.text
        assert f'<meta name="csrf-token" content="{csrf_cookie}">' in response.text

    # 不存在的实例 id 跳转到 /instances
    for missing_path in (
        "/instances/999999",
        "/instances/999999/edit",
        "/instances/999999/torrents/add",
    ):
        missing = client.get(missing_path, follow_redirects=False)
        assert missing.status_code == 303
        assert missing.headers["location"] == "/instances"


def test_spa_missing_build_returns_503(client, tmp_path, monkeypatch):
    monkeypatch.setattr(pages_router, "SPA_INDEX_PATH", tmp_path / "not-built.html")
    response = client.get("/login")
    assert response.status_code == 503
    assert response.headers.get("cache-control") == "no-store"
    assert "前端" in response.text


def test_spa_bootstrap_escapes_script_tag(client, spa_shell):
    container = client.app.state.container
    original_settings = container.settings
    container.settings = replace(original_settings, app_name="</script><script>alert(1)</script>")
    try:
        response = client.get("/login")
        assert response.status_code == 200
        assert "</script><script>alert(1)" not in response.text
        assert r"<\/script><script>alert(1)<\/script>" in response.text
        match = re.search(r"window\.__APP_BOOTSTRAP__ = (\{.*?\});</script>", response.text)
        assert match is not None
        parsed = json.loads(match.group(1))
        assert parsed["appName"] == "</script><script>alert(1)</script>"
        assert parsed["authenticated"] is False
    finally:
        container.settings = original_settings


def test_torrent_list_partial_endpoint(client, monkeypatch, spa_shell):
    """Partial refresh endpoint: auth required, 404 for missing instance,
    502 when qB unreachable; renders rows when torrents are available."""
    # 未登录 -> 401
    response = client.get("/instances/1/torrents/partial")
    assert response.status_code == 401

    csrf_token = _inject_session(client)

    # 实例不存在 -> 404
    assert client.get("/instances/999999/torrents/partial").status_code == 404

    instance_id = _create_instance_via_api(client, csrf_token, "qb-partial", 18082)

    # 详情页不再同步阻塞调用 get_torrents()，直接返回 SPA shell
    detail = client.get(f"/instances/{instance_id}")
    assert detail.status_code == 200
    assert 'id="root"' in detail.text
    assert "window.__APP_BOOTSTRAP__" in detail.text

    # qB 不可达 -> 502 JSON
    assert client.get(f"/instances/{instance_id}/torrents/partial").status_code == 502

    # 有种子数据时返回 {count, html}，行内按钮带实例 id
    import app.services.qb_instance_service as svc

    fake_torrents = [
        {
            "hash": "abcdef0123456789",
            "name": "示例种子 <测试>",
            "size": 1048576,
            "progress": 0.5,
            "dlspeed": 1024,
            "upspeed": 2048,
            "state": "downloading",
            "num_seeds": 2,
            "num_complete": 3,
            "num_leechs": 1,
            "num_incomplete": 1,
            "downloaded": 524288,
            "uploaded": 1048576,
            "ratio": 2.0,
        }
    ]

    async def fake_get_torrents(self, instance_id, **kwargs):
        return list(fake_torrents)

    monkeypatch.setattr(svc.QBInstanceService, "get_torrents", fake_get_torrents)
    response = client.get(f"/instances/{instance_id}/torrents/partial")
    assert response.status_code == 200
    payload = response.json()
    assert payload["count"] == 1
    assert "示例种子" in payload["html"]
    assert f'data-instance="{instance_id}"' in payload["html"]
    assert 'data-action="reannounce-one"' in payload["html"]


def test_get_single_instance_api(client):
    assert client.get("/api/v1/instances/1").status_code == 401

    csrf_token = _inject_session(client)
    instance_id = _create_instance_via_api(client, csrf_token, "qb-single", 18083)

    ok_resp = client.get(f"/api/v1/instances/{instance_id}")
    assert ok_resp.status_code == 200
    data = ok_resp.json()
    assert data["id"] == instance_id
    assert data["name"] == "qb-single"

    not_found = client.get("/api/v1/instances/999999")
    assert not_found.status_code == 404


def test_list_runs_paginated_api(client):
    assert client.get("/api/v1/runs").status_code == 401

    csrf_token = _inject_session(client)
    id1 = _create_instance_via_api(client, csrf_token, "qb-runs-1", 18084)
    id2 = _create_instance_via_api(client, csrf_token, "qb-runs-2", 18085)

    run_repo = client.app.state.container.reannounce_run_repository
    for i in range(3):
        run = run_repo.create(id1, "manual")
        run_repo.mark_finished(run.id, "succeeded", i + 1)
    run2 = run_repo.create(id2, "scheduled")
    run_repo.mark_finished(run2.id, "failed", 0, "timeout")

    page1 = client.get("/api/v1/runs?page=1&page_size=2")
    assert page1.status_code == 200
    p1 = page1.json()
    assert p1["total"] == 4
    assert p1["page"] == 1
    assert p1["page_size"] == 2
    assert p1["total_pages"] == 2
    assert len(p1["items"]) == 2
    assert p1["items"][0]["qb_instance_id"] == id2

    page2 = client.get("/api/v1/runs?page=2&page_size=2")
    assert page2.status_code == 200
    assert len(page2.json()["items"]) == 2

    filtered = client.get(f"/api/v1/runs?instance_id={id1}")
    assert filtered.status_code == 200
    fdata = filtered.json()
    assert fdata["total"] == 3
    assert fdata["total_pages"] == 1
    assert all(item["qb_instance_id"] == id1 for item in fdata["items"])

    assert client.get("/api/v1/runs?instance_id=999999").status_code == 404
    assert client.get("/api/v1/runs?page=0").status_code == 422
    assert client.get("/api/v1/runs?page_size=201").status_code == 422


def test_auth_json_endpoints_and_config(client, monkeypatch):
    monkeypatch.setattr(auth_router, "_login_attempts", {})

    cfg = client.get("/auth/config")
    assert cfg.status_code == 200
    assert cfg.json() == {"app_name": client.app.state.container.settings.app_name}

    assert client.get("/auth/me").status_code == 401

    bad_login = client.post(
        "/auth/login",
        headers={"Accept": "application/json"},
        data={"username": "admin", "password": "wrong-password"},
    )
    assert bad_login.status_code == 401
    assert "detail" in bad_login.json()

    ok_login = client.post(
        "/auth/login",
        headers={"Accept": "application/json"},
        data={"username": "admin", "password": "password123"},
    )
    assert ok_login.status_code == 200
    login_data = ok_login.json()
    assert login_data["username"] == "admin"
    assert login_data["csrf_token"]

    me_resp = client.get("/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json() == {
        "username": "admin",
        "app_name": client.app.state.container.settings.app_name,
        "csrf_token": login_data["csrf_token"],
    }

    bad_logout = client.post(
        "/auth/logout",
        headers={"Accept": "application/json"},
    )
    assert bad_logout.status_code == 403

    ok_logout = client.post(
        "/auth/logout",
        headers={"Accept": "application/json", "X-CSRF-Token": login_data["csrf_token"]},
    )
    assert ok_logout.status_code == 200
    assert ok_logout.json() == {"status": "logged_out"}
    assert client.get("/auth/me").status_code == 401
