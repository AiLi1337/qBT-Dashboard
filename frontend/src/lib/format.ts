const BYTE_UNITS = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"] as const

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) {
    return "0 B"
  }
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  if (unitIndex === 0) {
    return `${Math.round(value)} B`
  }
  return `${value.toFixed(value >= 10 ? 1 : 2)} ${BYTE_UNITS[unitIndex]}`
}

export function formatSpeed(bytesPerSec: number | null | undefined): string {
  if (
    bytesPerSec === null ||
    bytesPerSec === undefined ||
    !Number.isFinite(bytesPerSec) ||
    bytesPerSec <= 0
  ) {
    return "0 B/s"
  }
  return `${formatBytes(bytesPerSec)}/s`
}

const beijingFormatter = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
})

export function formatBeijingTime(
  value: string | Date | null | undefined
): string {
  if (!value) return "-"
  let date: Date
  if (value instanceof Date) {
    date = value
  } else {
    const hasTz = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(value)
    date = new Date(hasTz ? value : `${value}Z`)
  }
  if (Number.isNaN(date.getTime())) {
    return typeof value === "string" ? value : "-"
  }
  const parts = beijingFormatter.formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? ""
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`
}

export function maskUrlHost(url: string | null | undefined): string {
  if (!url) return ""
  const match = url.match(
    /^(https?:\/\/)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(.*)$/
  )
  if (!match) return url
  return `${match[1]}${match[2]}.${match[3]}.*.***${match[6]}`
}

export type TorrentStateTone = "info" | "success" | "warning" | "danger" | "muted"

export interface TorrentStateMeta {
  label: string
  tone: TorrentStateTone
}

const TORRENT_STATE_MAP: Record<string, TorrentStateMeta> = {
  downloading: { label: "下载中", tone: "info" },
  forceddl: { label: "强制下载", tone: "info" },
  metadl: { label: "获取元数据", tone: "info" },
  stalleddl: { label: "下载等待", tone: "warning" },
  queueddl: { label: "下载排队", tone: "muted" },
  allocating: { label: "分配空间", tone: "info" },
  uploading: { label: "做种中", tone: "success" },
  forcedup: { label: "强制做种", tone: "success" },
  stalledup: { label: "做种等待", tone: "success" },
  queuedup: { label: "做种排队", tone: "muted" },
  seeding: { label: "做种中", tone: "success" },
  pauseddl: { label: "已暂停", tone: "muted" },
  pausedup: { label: "已完成", tone: "muted" },
  stoppeddl: { label: "已停止", tone: "muted" },
  stoppedup: { label: "已完成", tone: "muted" },
  paused: { label: "已暂停", tone: "muted" },
  checkingdl: { label: "校验中", tone: "warning" },
  checkingup: { label: "校验中", tone: "warning" },
  checkingresumedata: { label: "恢复校验", tone: "warning" },
  moving: { label: "移动中", tone: "info" },
  error: { label: "错误", tone: "danger" },
  missingfiles: { label: "文件丢失", tone: "danger" },
  unknown: { label: "未知", tone: "danger" },
}

export function getTorrentStateMeta(
  state: string | null | undefined
): TorrentStateMeta {
  const raw = (state ?? "").trim()
  if (!raw) return { label: "未知", tone: "muted" }
  const normalized = raw.toLowerCase()
  const matched = TORRENT_STATE_MAP[normalized]
  if (matched) return matched
  if (normalized.includes("error")) {
    return { label: raw, tone: "danger" }
  }
  if (normalized.includes("check")) {
    return { label: raw, tone: "warning" }
  }
  return { label: raw, tone: "muted" }
}

export function formatSeedPeer(
  connected: number | null | undefined,
  total: number | null | undefined
): string {
  const c = connected ?? 0
  const t = total ?? 0
  const unconnected = Math.max(0, t - c)
  return `${c}(${unconnected})`
}

export function formatRatio(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) {
    return "0.00"
  }
  return ratio.toFixed(2)
}
