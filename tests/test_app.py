from __future__ import annotations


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


def test_edit_and_add_torrent_pages_render(client):
    client.post(
        "/auth/login",
        data={"username": "admin", "password": "password123"},
        follow_redirects=False,
    )
    csrf_cookie = client.cookies.get("qbpanel_csrf")
    created = client.post(
        "/api/v1/instances",
        headers={"X-CSRF-Token": csrf_cookie},
        json={
            "name": "qb-pages",
            "base_url": "http://127.0.0.1:18081",
            "username": "admin",
            "password": "secret",
            "verify_tls": False,
            "enabled": True,
            "reannounce_enabled": True,
            "interval_minutes": 60,
            "request_timeout_seconds": 15,
        },
    )
    assert created.status_code == 201
    instance_id = created.json()["id"]
    for path in (f"/instances/{instance_id}/edit", f"/instances/{instance_id}/torrents/add"):
        response = client.get(path)
        assert response.status_code == 200
        assert f"data-update-instance-form=\"{instance_id}\"" in response.text or f"data-instance=\"{instance_id}\"" in response.text


def test_torrent_list_partial_endpoint(client, monkeypatch):
    """Partial refresh endpoint: auth required, 404 for missing instance,
    502 when qB unreachable; renders rows when torrents are available."""
    # 未登录 -> 401
    response = client.get("/instances/1/torrents/partial")
    assert response.status_code == 401

    # 直接植入会话（绕过登录路由的 5/60s 限流，限流本身由 test_app 既有用例覆盖）
    container = client.app.state.container
    session_context, signed_session = container.auth_service.login("admin", "password123")
    client.cookies.set(container.settings.session_cookie_name, signed_session)
    client.cookies.set(container.settings.csrf_cookie_name, session_context.session.csrf_token)
    csrf_token = session_context.session.csrf_token

    # 实例不存在 -> 404
    assert client.get("/instances/999999/torrents/partial").status_code == 404

    created = client.post(
        "/api/v1/instances",
        headers={"X-CSRF-Token": csrf_token},
        json={
            "name": "qb-partial",
            "base_url": "http://127.0.0.1:18082",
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
    instance_id = created.json()["id"]

    # 详情页包含局部刷新容器与刷新按钮
    detail = client.get(f"/instances/{instance_id}")
    assert detail.status_code == 200
    assert 'id="torrent-list-body"' in detail.text
    assert 'id="detail-refresh-btn"' in detail.text

    # qB 不可达 -> 502 JSON（前端据此 toast，保留已有表格）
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
