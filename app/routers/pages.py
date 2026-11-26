from __future__ import annotations

import json
import math
from html import escape as html_escape
from pathlib import Path

from fastapi import APIRouter, Request, status
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse

from app.deps import get_container, get_current_session
from app.domain import SessionContext
from app.services import AuthError, QBInstanceServiceError

router = APIRouter()

SPA_INDEX_PATH = Path(__file__).resolve().parent.parent / "static" / "web" / "index.html"


def _page_session_or_redirect(request: Request) -> SessionContext | None:
    try:
        return get_current_session(request)
    except AuthError:
        return None


def _render_spa(request: Request, session_context: SessionContext | None) -> HTMLResponse:
    """Serve the built React SPA shell with injected CSRF meta and bootstrap JSON."""
    if not SPA_INDEX_PATH.exists():
        return HTMLResponse(
            content=(
                "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\">"
                "<title>前端未构建</title></head><body>"
                "<h1>前端资源未构建</h1>"
                "<p>请先在 frontend/ 目录执行 npm run build 生成 app/static/web/index.html。</p>"
                "</body></html>"
            ),
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            headers={"Cache-Control": "no-store"},
        )

    html = SPA_INDEX_PATH.read_text(encoding="utf-8")
    container = get_container(request)
    csrf_token = session_context.session.csrf_token if session_context is not None else ""
    username = session_context.user.username if session_context is not None else None
    bootstrap = {
        "appName": container.settings.app_name,
        "username": username,
        "csrfToken": csrf_token,
        "authenticated": session_context is not None,
    }
    bootstrap_json = json.dumps(bootstrap, ensure_ascii=False).replace("</", "<\\/")
    escaped_csrf = html_escape(csrf_token, quote=True)
    injection = (
        f'<meta name="csrf-token" content="{escaped_csrf}">\n'
        f"<script>window.__APP_BOOTSTRAP__ = {bootstrap_json};</script>\n"
    )

    if "</head>" in html:
        rendered = html.replace("</head>", f"{injection}</head>", 1)
    elif "</HEAD>" in html:
        rendered = html.replace("</HEAD>", f"{injection}</HEAD>", 1)
    else:
        rendered = f"{injection}{html}"

    return HTMLResponse(
        content=rendered,
        status_code=status.HTTP_200_OK,
        headers={"Cache-Control": "no-store"},
    )


def format_size(bytes_value: int) -> str:
    """Format bytes to human readable string."""
    if bytes_value == 0:
        return "0 B"
    units = ["B", "KB", "MB", "GB", "TB"]
    i = int(math.floor(math.log(bytes_value, 1024)))
    size = bytes_value / (1024 ** i)
    return f"{size:.1f} {units[i]}"


def _format_torrent_rows(torrents: list[dict], instance_id: int) -> None:
    """Add display-only fields to torrent dicts (shared by partial refresh)."""
    for t in torrents:
        t["instance_id"] = instance_id
        t["size_formatted"] = format_size(t.get("size", 0))
        t["downloaded_formatted"] = format_size(t.get("downloaded", 0))
        t["uploaded_formatted"] = format_size(t.get("uploaded", 0))
        t["progress_pct"] = int(t.get("progress", 0) * 100)
        t["dlspeed_formatted"] = format_size(t.get("dlspeed", 0)) + "/s"
        t["upspeed_formatted"] = format_size(t.get("upspeed", 0)) + "/s"


@router.get("/")
def dashboard(request: Request):
    """Dashboard home page."""
    session_context = _page_session_or_redirect(request)
    if session_context is None:
        return RedirectResponse("/login", status_code=status.HTTP_303_SEE_OTHER)
    return _render_spa(request, session_context)


@router.get("/login")
def login_page(request: Request):
    """Login page."""
    session_context = _page_session_or_redirect(request)
    if session_context is not None:
        return RedirectResponse("/", status_code=status.HTTP_303_SEE_OTHER)
    return _render_spa(request, None)


@router.get("/instances")
def instances_page(request: Request):
    """Instances management page."""
    session_context = _page_session_or_redirect(request)
    if session_context is None:
        return RedirectResponse("/login", status_code=status.HTTP_303_SEE_OTHER)
    return _render_spa(request, session_context)


@router.get("/runs")
def runs_page(request: Request):
    """Run logs page."""
    session_context = _page_session_or_redirect(request)
    if session_context is None:
        return RedirectResponse("/login", status_code=status.HTTP_303_SEE_OTHER)
    return _render_spa(request, session_context)


@router.get("/instances/{instance_id}")
def instance_detail(request: Request, instance_id: int):
    """Instance detail page (torrents loaded asynchronously by SPA)."""
    session_context = _page_session_or_redirect(request)
    if session_context is None:
        return RedirectResponse("/login", status_code=status.HTTP_303_SEE_OTHER)

    container = get_container(request)
    try:
        container.qb_instance_service.get_instance(instance_id)
    except QBInstanceServiceError:
        return RedirectResponse("/instances", status_code=status.HTTP_303_SEE_OTHER)

    return _render_spa(request, session_context)


@router.get("/instances/{instance_id}/torrents/partial")
async def instance_torrents_partial(request: Request, instance_id: int):
    """Render the torrent list fragment as JSON {count, html} for in-page refresh."""
    session_context = _page_session_or_redirect(request)
    if session_context is None:
        return JSONResponse(status_code=status.HTTP_401_UNAUTHORIZED, content={"detail": "未登录"})

    container = get_container(request)
    try:
        container.qb_instance_service.get_instance(instance_id)
    except QBInstanceServiceError:
        return JSONResponse(status_code=status.HTTP_404_NOT_FOUND, content={"detail": "实例不存在"})

    try:
        torrents = await container.qb_instance_service.get_torrents(instance_id)
    except QBInstanceServiceError as exc:
        return JSONResponse(status_code=status.HTTP_502_BAD_GATEWAY, content={"detail": str(exc)})

    _format_torrent_rows(torrents, instance_id)
    template = container.templates.env.get_template("_torrent_list.html")
    html = template.render(torrents=torrents)
    return JSONResponse(content={"count": len(torrents), "html": html})


@router.get("/instances/{instance_id}/edit")
def instance_edit_page(request: Request, instance_id: int):
    """Standalone instance edit page."""
    session_context = _page_session_or_redirect(request)
    if session_context is None:
        return RedirectResponse("/login", status_code=status.HTTP_303_SEE_OTHER)
    container = get_container(request)
    try:
        container.qb_instance_service.get_instance(instance_id)
    except QBInstanceServiceError:
        return RedirectResponse("/instances", status_code=status.HTTP_303_SEE_OTHER)
    return _render_spa(request, session_context)


@router.get("/instances/{instance_id}/torrents/add")
def instance_add_torrent_page(request: Request, instance_id: int):
    """Standalone add torrent page."""
    session_context = _page_session_or_redirect(request)
    if session_context is None:
        return RedirectResponse("/login", status_code=status.HTTP_303_SEE_OTHER)
    container = get_container(request)
    try:
        container.qb_instance_service.get_instance(instance_id)
    except QBInstanceServiceError:
        return RedirectResponse("/instances", status_code=status.HTTP_303_SEE_OTHER)
    return _render_spa(request, session_context)
