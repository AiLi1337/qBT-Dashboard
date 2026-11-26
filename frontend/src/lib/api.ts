export interface BootstrapData {
  appName: string
  username: string | null
  csrfToken: string
  authenticated: boolean
}

export interface AuthConfig {
  app_name: string
}

export interface AuthMe {
  username: string
  app_name: string
  csrf_token: string
}

export interface LoginResponse {
  username: string
  csrf_token: string
}

export interface LogoutResponse {
  status: string
}

export interface DashboardSummary {
  total_instances: number
  enabled_instances: number
  recent_runs: number
}

export interface QBInstance {
  id: number
  name: string
  base_url: string
  username: string
  verify_tls: boolean
  enabled: boolean
  reannounce_enabled: boolean
  interval_minutes: number
  request_timeout_seconds: number
  retry_count: number
  app_version: string | null
  webapi_version: string | null
  last_status: string | null
  last_error_message: string | null
  last_checked_at: string | null
  last_run_at: string | null
  created_at: string
  updated_at: string
}

export interface QBInstanceCreatePayload {
  name: string
  base_url: string
  username: string
  password: string
  verify_tls?: boolean
  enabled?: boolean
  reannounce_enabled?: boolean
  interval_minutes?: number
  request_timeout_seconds?: number
  retry_count?: number
}

export type QBInstanceUpdatePayload = Partial<QBInstanceCreatePayload>

export interface QBConnectionStatus {
  reachable: boolean
  authenticated: boolean
  app_version: string | null
  webapi_version: string | null
  message: string
}

export interface ReannounceRun {
  id: number
  qb_instance_id: number
  trigger_source: string
  status: string
  started_at: string
  finished_at: string | null
  torrent_count: number
  error_message: string | null
}

export interface PaginatedRuns {
  items: ReannounceRun[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface TorrentItem {
  hash: string
  name: string
  size: number
  progress: number
  dlspeed: number
  upspeed: number
  state: string
  category?: string
  tags?: string
  added_on?: number
  completion_on?: number | null
  downloaded: number
  uploaded: number
  ratio: number
  save_path?: string
  num_seeds: number
  num_complete: number
  num_leechs: number
  num_incomplete: number
  total_size?: number
}

export interface TorrentSummary {
  total_count: number
  downloading: number
  seeding: number
  paused: number
  checking: number
  error: number
  total_downloaded: number
  total_uploaded: number
}

export interface TorrentProperties {
  save_path: string
  download_path: string | null
  creation_date: number | null
  piece_size: number
  pieces_num: number
  pieces_have: number
  progress: number
  downloaded: number
  uploaded: number
  download_speed: number
  upload_speed: number
  active: boolean
  semi_active: boolean
  inactive: boolean
  resume_cap: number
  nb_seeds: number
  total_seeds: number
  nb_leechs: number
  total_leechs: number
  torrent_size: number
  total_size: number
  comment: string
  free_space_on_disk: number
}

export interface TransferInfo {
  dl_info_speed: number
  dl_info_data: number
  up_info_speed: number
  up_info_data: number
  dl_rate_limit: number
  up_rate_limit: number
  dht_nodes: number
  connection_status: string
}

export interface AddTorrentPayload {
  urls: string
  savepath?: string
  upload_limit_speed?: number
  download_limit_speed?: number
}

export interface RunNowResponse {
  status: string
  torrent_count: number
  app_version: string | null
  webapi_version: string | null
}

export interface RecheckResponse {
  status: string
  torrent_count: number
}

export interface BatchActionResponse {
  status: string
  torrent_count: number
}

export interface ActionStatusResponse {
  status: string
}

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}

declare global {
  interface Window {
    __APP_BOOTSTRAP__?: BootstrapData
  }
}

let memoryCsrfToken: string | null = null

export function getBootstrap(): BootstrapData | null {
  if (typeof window === "undefined") return null
  return window.__APP_BOOTSTRAP__ ?? null
}

export function setCsrfToken(token: string | null): void {
  memoryCsrfToken = token
}

function readCookie(name: string): string {
  if (typeof document === "undefined" || !document.cookie) return ""
  const prefix = `${encodeURIComponent(name)}=`
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length))
    }
  }
  return ""
}

export function getCsrfToken(): string {
  if (memoryCsrfToken) return memoryCsrfToken

  const bootstrapToken = getBootstrap()?.csrfToken
  if (bootstrapToken) return bootstrapToken

  if (typeof document !== "undefined") {
    const metaContent = document
      .querySelector('meta[name="csrf-token"]')
      ?.getAttribute("content")
    if (metaContent) return metaContent
  }

  return readCookie("qbpanel_csrf")
}

function extractErrorMessage(data: unknown, status: number): string {
  if (typeof data === "object" && data !== null && "detail" in data) {
    const detail = (data as { detail: unknown }).detail
    if (typeof detail === "string" && detail.trim()) {
      return detail
    }
    if (Array.isArray(detail)) {
      const messages = detail
        .map((item) => {
          if (typeof item === "object" && item !== null && "msg" in item) {
            return String((item as { msg: unknown }).msg)
          }
          return typeof item === "string" ? item : JSON.stringify(item)
        })
        .filter(Boolean)
      if (messages.length > 0) return messages.join("；")
    }
    if (detail !== undefined && detail !== null) {
      return JSON.stringify(detail)
    }
  }
  if (typeof data === "string" && data.trim()) {
    return data
  }
  return `请求失败 (${status})`
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers)
  const csrfToken = getCsrfToken()
  if (csrfToken && !headers.has("X-CSRF-Token")) {
    headers.set("X-CSRF-Token", csrfToken)
  }

  if (
    options.body !== undefined &&
    typeof options.body === "string" &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json")
  }

  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers,
  })

  if (response.status === 204 || response.status === 205) {
    return undefined as T
  }

  const contentType = response.headers.get("content-type") ?? ""
  const data: unknown = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text().catch(() => "")

  if (response.status === 401) {
    if (
      typeof window !== "undefined" &&
      window.location.pathname !== "/login"
    ) {
      window.location.assign("/login")
    }
    throw new ApiError(extractErrorMessage(data, response.status), 401)
  }

  if (!response.ok) {
    throw new ApiError(
      extractErrorMessage(data, response.status),
      response.status
    )
  }

  return data as T
}

export function fetchAuthConfig(): Promise<AuthConfig> {
  return apiFetch<AuthConfig>("/auth/config")
}

export async function fetchMe(): Promise<AuthMe> {
  const me = await apiFetch<AuthMe>("/auth/me")
  if (me.csrf_token) {
    setCsrfToken(me.csrf_token)
  }
  return me
}

export async function login(
  username: string,
  password: string
): Promise<LoginResponse> {
  const body = new URLSearchParams()
  body.set("username", username)
  body.set("password", password)

  const res = await apiFetch<LoginResponse>("/auth/login", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  })
  if (res.csrf_token) {
    setCsrfToken(res.csrf_token)
  }
  return res
}

export async function logout(): Promise<LogoutResponse> {
  const res = await apiFetch<LogoutResponse>("/auth/logout", {
    method: "POST",
    headers: {
      Accept: "application/json",
    },
  })
  setCsrfToken(null)
  if (typeof window !== "undefined" && window.__APP_BOOTSTRAP__) {
    window.__APP_BOOTSTRAP__ = {
      ...window.__APP_BOOTSTRAP__,
      authenticated: false,
      username: null,
      csrfToken: "",
    }
  }
  return res
}

export function fetchSummary(): Promise<DashboardSummary> {
  return apiFetch<DashboardSummary>("/api/v1/summary")
}

export function fetchInstances(): Promise<QBInstance[]> {
  return apiFetch<QBInstance[]>("/api/v1/instances")
}

export function fetchInstance(id: number): Promise<QBInstance> {
  return apiFetch<QBInstance>(`/api/v1/instances/${id}`)
}

export function createInstance(
  payload: QBInstanceCreatePayload
): Promise<QBInstance> {
  return apiFetch<QBInstance>("/api/v1/instances", {
    method: "POST",
    body: JSON.stringify(payload),
  })
}

export function updateInstance(
  id: number,
  payload: QBInstanceUpdatePayload
): Promise<QBInstance> {
  return apiFetch<QBInstance>(`/api/v1/instances/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  })
}

export function deleteInstance(id: number): Promise<void> {
  return apiFetch<void>(`/api/v1/instances/${id}`, {
    method: "DELETE",
  })
}

export function testConnection(id: number): Promise<QBConnectionStatus> {
  return apiFetch<QBConnectionStatus>(
    `/api/v1/instances/${id}/test-connection`,
    {
      method: "POST",
    }
  )
}

export function runNow(id: number): Promise<RunNowResponse> {
  return apiFetch<RunNowResponse>(`/api/v1/instances/${id}/run-now`, {
    method: "POST",
  })
}

export function recheckAll(id: number): Promise<RecheckResponse> {
  return apiFetch<RecheckResponse>(`/api/v1/instances/${id}/recheck`, {
    method: "POST",
  })
}

export function fetchRuns(params?: {
  page?: number
  page_size?: number
  instance_id?: number | null
}): Promise<PaginatedRuns> {
  const search = new URLSearchParams()
  if (params?.page !== undefined) {
    search.set("page", String(params.page))
  }
  if (params?.page_size !== undefined) {
    search.set("page_size", String(params.page_size))
  }
  if (params?.instance_id !== undefined && params.instance_id !== null) {
    search.set("instance_id", String(params.instance_id))
  }
  const qs = search.toString()
  return apiFetch<PaginatedRuns>(qs ? `/api/v1/runs?${qs}` : "/api/v1/runs")
}

export function fetchInstanceRuns(
  instanceId: number
): Promise<ReannounceRun[]> {
  return apiFetch<ReannounceRun[]>(`/api/v1/instances/${instanceId}/runs`)
}

export function fetchTorrents(instanceId: number): Promise<TorrentItem[]> {
  return apiFetch<TorrentItem[]>(`/api/v1/instances/${instanceId}/torrents`)
}

export function fetchTorrentSummary(
  instanceId: number
): Promise<TorrentSummary> {
  return apiFetch<TorrentSummary>(
    `/api/v1/instances/${instanceId}/torrents/summary`
  )
}

export function fetchTorrentProperties(
  instanceId: number,
  hash: string
): Promise<TorrentProperties> {
  return apiFetch<TorrentProperties>(
    `/api/v1/instances/${instanceId}/torrents/${encodeURIComponent(hash)}/properties`
  )
}

export function reannounceTorrent(
  instanceId: number,
  hash: string
): Promise<ActionStatusResponse> {
  return apiFetch<ActionStatusResponse>(
    `/api/v1/instances/${instanceId}/torrents/${encodeURIComponent(hash)}/reannounce`,
    { method: "POST" }
  )
}

export function recheckTorrent(
  instanceId: number,
  hash: string
): Promise<ActionStatusResponse> {
  return apiFetch<ActionStatusResponse>(
    `/api/v1/instances/${instanceId}/torrents/${encodeURIComponent(hash)}/recheck`,
    { method: "POST" }
  )
}

export function reannounceBatch(
  instanceId: number,
  hashes: string[]
): Promise<BatchActionResponse> {
  return apiFetch<BatchActionResponse>(
    `/api/v1/instances/${instanceId}/torrents/reannounce-batch`,
    {
      method: "POST",
      body: JSON.stringify({ hashes }),
    }
  )
}

export function recheckBatch(
  instanceId: number,
  hashes: string[]
): Promise<BatchActionResponse> {
  return apiFetch<BatchActionResponse>(
    `/api/v1/instances/${instanceId}/torrents/recheck-batch`,
    {
      method: "POST",
      body: JSON.stringify({ hashes }),
    }
  )
}

export function fetchTransferInfo(instanceId: number): Promise<TransferInfo> {
  return apiFetch<TransferInfo>(`/api/v1/instances/${instanceId}/transfer-info`)
}

export function addTorrent(
  instanceId: number,
  payload: AddTorrentPayload
): Promise<ActionStatusResponse> {
  return apiFetch<ActionStatusResponse>(
    `/api/v1/instances/${instanceId}/torrents/add`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  )
}
