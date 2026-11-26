import * as React from "react"
import { Link, useParams } from "react-router-dom"
import { cn } from "cn"
import {
  ActivityIcon,
  AlertCircleIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  CheckCircle2Icon,
  DatabaseIcon,
  FileTextIcon,
  HardDriveIcon,
  InboxIcon,
  MegaphoneIcon,
  MoreHorizontalIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCwIcon,
  SearchIcon,
  SettingsIcon,
  XIcon,
} from "lucide-react"

import { AppShell } from "@/components/layout/AppShell"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  fetchInstance,
  fetchTorrentProperties,
  fetchTorrents,
  fetchTransferInfo,
  reannounceBatch,
  reannounceTorrent,
  recheckBatch,
  recheckTorrent,
  runNow,
  type QBInstance,
  type TorrentItem,
  type TorrentProperties,
  type TransferInfo,
} from "@/lib/api"
import {
  formatBeijingTime,
  formatBytes,
  formatRatio,
  formatSeedPeer,
  formatSpeed,
  getTorrentStateMeta,
  type TorrentStateTone,
} from "@/lib/format"

type StateFilter = "all" | "downloading" | "seeding" | "paused" | "error"

const AUTO_REFRESH_MS = 30_000

const STATE_FILTER_OPTIONS: Array<{ value: StateFilter; label: string }> = [
  { value: "all", label: "全部" },
  { value: "downloading", label: "下载中" },
  { value: "seeding", label: "做种中" },
  { value: "paused", label: "暂停" },
  { value: "error", label: "异常" },
]

const TONE_BADGE_CLASS_MAP: Record<TorrentStateTone, string> = {
  info: "border-status-info/30 bg-status-info/15 text-status-info",
  success: "border-status-success/30 bg-status-success/15 text-status-success",
  warning: "border-status-warning/30 bg-status-warning/15 text-status-warning",
  danger: "",
  muted: "",
}

function getTorrentCategory(state: string | null | undefined): Exclude<StateFilter, "all"> | "other" {
  const normalized = (state ?? "").trim().toLowerCase()
  if (
    normalized === "error" ||
    normalized === "missingfiles" ||
    normalized === "unknown" ||
    normalized.includes("error")
  ) {
    return "error"
  }
  if (
    normalized === "pauseddl" ||
    normalized === "pausedup" ||
    normalized === "stoppeddl" ||
    normalized === "stoppedup" ||
    normalized === "paused"
  ) {
    return "paused"
  }
  if (
    normalized === "uploading" ||
    normalized === "forcedup" ||
    normalized === "stalledup" ||
    normalized === "queuedup" ||
    normalized === "seeding" ||
    normalized === "checkingup"
  ) {
    return "seeding"
  }
  if (
    normalized === "downloading" ||
    normalized === "forceddl" ||
    normalized === "metadl" ||
    normalized === "stalleddl" ||
    normalized === "queueddl" ||
    normalized === "allocating" ||
    normalized === "checkingdl" ||
    normalized === "checkingresumedata" ||
    normalized === "moving"
  ) {
    return "downloading"
  }
  return "other"
}

function renderTorrentStateBadge(state: string) {
  const meta = getTorrentStateMeta(state)
  if (meta.tone === "danger") {
    return <Badge variant="destructive">{meta.label}</Badge>
  }
  if (meta.tone === "muted") {
    return <Badge variant="secondary">{meta.label}</Badge>
  }
  return (
    <Badge variant="outline" className={cn(TONE_BADGE_CLASS_MAP[meta.tone])}>
      {meta.label}
    </Badge>
  )
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message
  }
  return fallback
}

function PropertyRow({
  label,
  value,
  mono = false,
}: {
  label: string
  value: React.ReactNode
  mono?: boolean
}) {
  return (
    <div className="flex flex-col gap-1 py-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div
        className={cn(
          "text-sm break-all text-foreground",
          mono && "font-mono tabular-nums"
        )}
      >
        {value}
      </div>
    </div>
  )
}

export default function InstanceDetailPage() {
  const { id } = useParams<{ id: string }>()
  return <InstanceDetailContent key={id ?? "invalid"} id={id} />
}

function InstanceDetailContent({ id }: { id: string | undefined }) {
  const instanceId = Number(id)
  const isValidId = Number.isInteger(instanceId) && instanceId > 0

  const [instance, setInstance] = React.useState<QBInstance | null>(null)
  const [torrents, setTorrents] = React.useState<TorrentItem[]>([])
  const [transferInfo, setTransferInfo] = React.useState<TransferInfo | null>(
    null
  )
  const [loading, setLoading] = React.useState(isValidId)
  const [refreshing, setRefreshing] = React.useState(false)
  const [instanceError, setInstanceError] = React.useState<string | null>(
    isValidId ? null : "无效的实例 ID"
  )
  const [torrentsError, setTorrentsError] = React.useState<string | null>(null)

  const [searchQuery, setSearchQuery] = React.useState("")
  const [stateFilter, setStateFilter] = React.useState<StateFilter>("all")
  const [autoRefresh, setAutoRefresh] = React.useState(true)

  const [selectedHashes, setSelectedHashes] = React.useState<Set<string>>(
    () => new Set()
  )
  const [runningAll, setRunningAll] = React.useState(false)
  const [batchAction, setBatchAction] = React.useState<
    "reannounce" | "recheck" | null
  >(null)
  const [rowPendingMap, setRowPendingMap] = React.useState<
    Record<string, "reannounce" | "recheck">
  >({})

  const [sheetOpen, setSheetOpen] = React.useState(false)
  const [activeTorrent, setActiveTorrent] = React.useState<TorrentItem | null>(
    null
  )
  const [properties, setProperties] = React.useState<TorrentProperties | null>(
    null
  )
  const [propertiesLoading, setPropertiesLoading] = React.useState(false)
  const [propertiesError, setPropertiesError] = React.useState<string | null>(
    null
  )

  const requestSeqRef = React.useRef(0)
  const propertiesSeqRef = React.useRef(0)

  const loadData = React.useCallback(
    async (mode: "refresh" | "silent" = "refresh") => {
      if (!isValidId) {
        return
      }

      const seq = ++requestSeqRef.current
      if (mode === "refresh") {
        setRefreshing(true)
      }

      const [instRes, torrentsRes, transferRes] = await Promise.allSettled([
        fetchInstance(instanceId),
        fetchTorrents(instanceId),
        fetchTransferInfo(instanceId),
      ])

      if (seq !== requestSeqRef.current) return

      if (instRes.status === "fulfilled") {
        setInstance(instRes.value)
        setInstanceError(null)
      } else {
        setInstanceError(getErrorMessage(instRes.reason, "加载实例信息失败"))
      }

      if (torrentsRes.status === "fulfilled") {
        const list = torrentsRes.value
        setTorrents(list)
        setTorrentsError(null)
        const validHashSet = new Set(list.map((t) => t.hash))
        setSelectedHashes((prev) => {
          if (prev.size === 0) return prev
          const next = new Set<string>()
          for (const h of prev) {
            if (validHashSet.has(h)) next.add(h)
          }
          return next.size === prev.size ? prev : next
        })
      } else {
        setTorrentsError(
          getErrorMessage(torrentsRes.reason, "获取种子列表失败")
        )
      }

      if (transferRes.status === "fulfilled") {
        setTransferInfo(transferRes.value)
      } else {
        setTransferInfo(null)
      }

      setLoading(false)
      setRefreshing(false)
    },
    [instanceId, isValidId]
  )

  React.useEffect(() => {
    if (!isValidId) return
    let active = true
    const seq = ++requestSeqRef.current
    void Promise.allSettled([
      fetchInstance(instanceId),
      fetchTorrents(instanceId),
      fetchTransferInfo(instanceId),
    ]).then(([instRes, torrentsRes, transferRes]) => {
      if (!active || seq !== requestSeqRef.current) return

      if (instRes.status === "fulfilled") {
        setInstance(instRes.value)
        setInstanceError(null)
      } else {
        setInstanceError(getErrorMessage(instRes.reason, "加载实例信息失败"))
      }

      if (torrentsRes.status === "fulfilled") {
        setTorrents(torrentsRes.value)
        setTorrentsError(null)
      } else {
        setTorrentsError(
          getErrorMessage(torrentsRes.reason, "获取种子列表失败")
        )
      }

      if (transferRes.status === "fulfilled") {
        setTransferInfo(transferRes.value)
      } else {
        setTransferInfo(null)
      }

      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [instanceId, isValidId])

  React.useEffect(() => {
    if (!autoRefresh || !isValidId) return
    const timer = window.setInterval(() => {
      void loadData("silent")
    }, AUTO_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [autoRefresh, isValidId, loadData])

  const loadProperties = React.useCallback(
    async (torrent: TorrentItem) => {
      if (!isValidId) return
      const seq = ++propertiesSeqRef.current
      setPropertiesLoading(true)
      setPropertiesError(null)
      setProperties(null)
      try {
        const data = await fetchTorrentProperties(instanceId, torrent.hash)
        if (seq !== propertiesSeqRef.current) return
        setProperties(data)
      } catch (err) {
        if (seq !== propertiesSeqRef.current) return
        setPropertiesError(getErrorMessage(err, "加载种子属性失败"))
      } finally {
        if (seq === propertiesSeqRef.current) {
          setPropertiesLoading(false)
        }
      }
    },
    [instanceId, isValidId]
  )

  const handleOpenProperties = React.useCallback(
    (torrent: TorrentItem) => {
      setActiveTorrent(torrent)
      setSheetOpen(true)
      void loadProperties(torrent)
    },
    [loadProperties]
  )

  const handleManualRefresh = React.useCallback(async () => {
    if (refreshing || loading) return
    await loadData("refresh")
  }, [loadData, loading, refreshing])

  const handleRunNow = React.useCallback(async () => {
    if (!isValidId || runningAll) return
    setRunningAll(true)
    try {
      const res = await runNow(instanceId)
      toast.add({
        title: "已触发全量汇报",
        description: `本次汇报共处理 ${res.torrent_count} 个种子`,
        type: "success",
      })
      void loadData("silent")
    } catch (err) {
      toast.add({
        title: "全量汇报失败",
        description: getErrorMessage(err, "请检查实例连接状态"),
        type: "error",
      })
    } finally {
      setRunningAll(false)
    }
  }, [instanceId, isValidId, loadData, runningAll])

  const handleSingleAction = React.useCallback(
    async (torrent: TorrentItem, action: "reannounce" | "recheck") => {
      if (!isValidId || rowPendingMap[torrent.hash]) return
      setRowPendingMap((prev) => ({ ...prev, [torrent.hash]: action }))
      try {
        if (action === "reannounce") {
          await reannounceTorrent(instanceId, torrent.hash)
          toast.add({
            title: "已发送汇报指令",
            description: torrent.name,
            type: "success",
          })
        } else {
          await recheckTorrent(instanceId, torrent.hash)
          toast.add({
            title: "已开始校验种子",
            description: torrent.name,
            type: "success",
          })
        }
        void loadData("silent")
      } catch (err) {
        toast.add({
          title: action === "reannounce" ? "汇报失败" : "校验失败",
          description: getErrorMessage(err, "操作执行失败"),
          type: "error",
        })
      } finally {
        setRowPendingMap((prev) => {
          const next = { ...prev }
          delete next[torrent.hash]
          return next
        })
      }
    },
    [instanceId, isValidId, loadData, rowPendingMap]
  )

  const handleBatchAction = React.useCallback(
    async (action: "reannounce" | "recheck") => {
      if (!isValidId || batchAction || selectedHashes.size === 0) return
      const hashes = Array.from(selectedHashes)
      setBatchAction(action)
      try {
        const res =
          action === "reannounce"
            ? await reannounceBatch(instanceId, hashes)
            : await recheckBatch(instanceId, hashes)
        toast.add({
          title:
            action === "reannounce"
              ? `已批量汇报 ${res.torrent_count} 个种子`
              : `已批量校验 ${res.torrent_count} 个种子`,
          type: "success",
        })
        setSelectedHashes(new Set())
        void loadData("silent")
      } catch (err) {
        toast.add({
          title: action === "reannounce" ? "批量汇报失败" : "批量校验失败",
          description: getErrorMessage(err, "批量操作失败"),
          type: "error",
        })
      } finally {
        setBatchAction(null)
      }
    },
    [batchAction, instanceId, isValidId, loadData, selectedHashes]
  )

  const stats = React.useMemo(() => {
    let downloading = 0
    let seeding = 0
    let paused = 0
    let error = 0
    let dlSpeedSum = 0
    let upSpeedSum = 0
    let dlDataSum = 0
    let upDataSum = 0

    for (const torrent of torrents) {
      const cat = getTorrentCategory(torrent.state)
      if (cat === "downloading") downloading += 1
      else if (cat === "seeding") seeding += 1
      else if (cat === "paused") paused += 1
      else if (cat === "error") error += 1

      dlSpeedSum += torrent.dlspeed || 0
      upSpeedSum += torrent.upspeed || 0
      dlDataSum += torrent.downloaded || 0
      upDataSum += torrent.uploaded || 0
    }

    return {
      total: torrents.length,
      downloading,
      seeding,
      paused,
      error,
      dlSpeed: transferInfo ? transferInfo.dl_info_speed : dlSpeedSum,
      upSpeed: transferInfo ? transferInfo.up_info_speed : upSpeedSum,
      dlData: transferInfo ? transferInfo.dl_info_data : dlDataSum,
      upData: transferInfo ? transferInfo.up_info_data : upDataSum,
    }
  }, [torrents, transferInfo])

  const filteredTorrents = React.useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase()
    return torrents.filter((torrent) => {
      if (stateFilter !== "all") {
        if (getTorrentCategory(torrent.state) !== stateFilter) {
          return false
        }
      }
      if (keyword) {
        const nameMatch = torrent.name.toLowerCase().includes(keyword)
        const hashMatch = torrent.hash.toLowerCase().includes(keyword)
        if (!nameMatch && !hashMatch) return false
      }
      return true
    })
  }, [searchQuery, stateFilter, torrents])

  const allFilteredSelected =
    filteredTorrents.length > 0 &&
    filteredTorrents.every((t) => selectedHashes.has(t.hash))
  const someFilteredSelected =
    filteredTorrents.some((t) => selectedHashes.has(t.hash)) &&
    !allFilteredSelected

  const handleToggleSelectAll = React.useCallback(
    (checked: boolean) => {
      setSelectedHashes((prev) => {
        const next = new Set(prev)
        if (checked) {
          for (const t of filteredTorrents) {
            next.add(t.hash)
          }
        } else {
          for (const t of filteredTorrents) {
            next.delete(t.hash)
          }
        }
        return next
      })
    },
    [filteredTorrents]
  )

  const handleToggleRow = React.useCallback((hash: string, checked: boolean) => {
    setSelectedHashes((prev) => {
      const next = new Set(prev)
      if (checked) {
        next.add(hash)
      } else {
        next.delete(hash)
      }
      return next
    })
  }, [])

  const pageTitle = instance?.name ?? "实例详情"

  const headerActions = (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={() => void handleManualRefresh()}
        disabled={!isValidId || refreshing || loading}
      >
        {refreshing || loading ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <RefreshCwIcon data-icon="inline-start" />
        )}
        <span className="hidden sm:inline">刷新</span>
      </Button>
      <Button
        size="sm"
        onClick={() => void handleRunNow()}
        disabled={!isValidId || runningAll || loading}
      >
        {runningAll ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <MegaphoneIcon data-icon="inline-start" />
        )}
        <span className="sm:hidden">汇报</span>
        <span className="hidden sm:inline">立即汇报全部</span>
      </Button>
      <div className="hidden items-center gap-2 sm:flex">
        {isValidId && (
          <>
            <Button
              variant="outline"
              size="sm"
              render={<Link to={`/instances/${instanceId}/edit`} />}
              nativeButton={false}
            >
              <SettingsIcon data-icon="inline-start" />
              编辑配置
            </Button>
            <Button
              variant="outline"
              size="sm"
              render={<Link to={`/instances/${instanceId}/torrents/add`} />}
              nativeButton={false}
            >
              <PlusIcon data-icon="inline-start" />
              派发种子
            </Button>
          </>
        )}
        <Button
          variant="ghost"
          size="sm"
          render={<Link to="/instances" />}
          nativeButton={false}
        >
          <ArrowLeftIcon data-icon="inline-start" />
          返回列表
        </Button>
      </div>
      <div className="sm:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="icon-sm" aria-label="更多操作" />
            }
          >
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              {isValidId && (
                <>
                  <DropdownMenuItem
                    render={<Link to={`/instances/${instanceId}/edit`} />}
                  >
                    <SettingsIcon />
                    编辑配置
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    render={
                      <Link to={`/instances/${instanceId}/torrents/add`} />
                    }
                  >
                    <PlusIcon />
                    派发种子
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem render={<Link to="/instances" />}>
                <ArrowLeftIcon />
                返回列表
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )

  return (
    <AppShell
      title={pageTitle}
      breadcrumbs={[
        { label: "仪表盘", href: "/" },
        { label: "实例节点", href: "/instances" },
        { label: instance?.name ?? `#${id ?? ""}` },
      ]}
      headerActions={headerActions}
    >
      {instanceError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>实例加载失败</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{instanceError}</span>
            <div className="flex items-center gap-2">
              {isValidId && (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => void loadData("refresh")}
                >
                  重试
                </Button>
              )}
              <Button
                variant="outline"
                size="xs"
                render={<Link to="/instances" />}
                nativeButton={false}
              >
                返回实例列表
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {/* 顶部 4 个统计 Card */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card size="sm">
          <CardHeader>
            <CardDescription className="flex items-center justify-between gap-2">
              <span>总任务数</span>
              <DatabaseIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {loading ? <Skeleton className="h-7 w-16" /> : stats.total}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {loading ? (
              <Skeleton className="h-4 w-32" />
            ) : (
              <span>
                暂停 {stats.paused} · 异常 {stats.error}
              </span>
            )}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardDescription className="flex items-center justify-between gap-2">
              <span>下载中 / 做种中</span>
              <ActivityIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {loading ? (
                <Skeleton className="h-7 w-24" />
              ) : (
                <span className="flex items-center gap-1.5">
                  <span className="text-status-info">{stats.downloading}</span>
                  <span className="text-muted-foreground">/</span>
                  <span className="text-status-success">{stats.seeding}</span>
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {loading ? (
              <Skeleton className="h-4 w-28" />
            ) : instance?.app_version ? (
              <span>qBittorrent {instance.app_version}</span>
            ) : (
              <span>实时队列分布</span>
            )}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardDescription className="flex items-center justify-between gap-2">
              <span>当前全局速率</span>
              <ArrowUpDownIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="font-mono text-base tabular-nums">
              {loading ? (
                <Skeleton className="h-7 w-36" />
              ) : (
                <div className="flex flex-col gap-0.5">
                  <span className="inline-flex items-center gap-1 text-status-info">
                    <ArrowDownIcon className="size-3.5" />
                    {formatSpeed(stats.dlSpeed)}
                  </span>
                  <span className="inline-flex items-center gap-1 text-status-success">
                    <ArrowUpIcon className="size-3.5" />
                    {formatSpeed(stats.upSpeed)}
                  </span>
                </div>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {loading ? (
              <Skeleton className="h-4 w-28" />
            ) : transferInfo ? (
              <span>DHT 节点 {transferInfo.dht_nodes}</span>
            ) : (
              <span>基于种子速率汇总</span>
            )}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardDescription className="flex items-center justify-between gap-2">
              <span>累计下载 / 上传</span>
              <HardDriveIcon className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="font-mono text-base tabular-nums">
              {loading ? (
                <Skeleton className="h-7 w-36" />
              ) : (
                <div className="flex flex-col gap-0.5">
                  <span>收 {formatBytes(stats.dlData)}</span>
                  <span className="text-muted-foreground">
                    发 {formatBytes(stats.upData)}
                  </span>
                </div>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {loading ? (
              <Skeleton className="h-4 w-28" />
            ) : transferInfo?.connection_status ? (
              <span>连接状态：{transferInfo.connection_status}</span>
            ) : (
              <span>实例会话累计流量</span>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 工具栏 */}
      <Card>
        <CardHeader className="border-b">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
              <InputGroup className="sm:max-w-xs">
                <InputGroupAddon>
                  <SearchIcon />
                </InputGroupAddon>
                <InputGroupInput
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索种子名称或 Hash..."
                  aria-label="搜索种子"
                />
                {searchQuery && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      aria-label="清空搜索"
                      onClick={() => setSearchQuery("")}
                    >
                      <XIcon />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>

              <ToggleGroup
                variant="outline"
                size="sm"
                spacing={1}
                value={[stateFilter]}
                onValueChange={(v) =>
                  setStateFilter((v[0] as StateFilter | undefined) ?? "all")
                }
                aria-label="按种子状态筛选"
                className="flex-wrap"
              >
                {STATE_FILTER_OPTIONS.map((opt) => (
                  <ToggleGroupItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            <Field
              orientation="horizontal"
              className="w-auto shrink-0 items-center gap-2"
            >
              <Switch
                id="auto-refresh-switch"
                checked={autoRefresh}
                onCheckedChange={setAutoRefresh}
              />
              <FieldLabel
                htmlFor="auto-refresh-switch"
                className="cursor-pointer font-normal whitespace-nowrap"
              >
                30 秒自动刷新
              </FieldLabel>
            </Field>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4 pt-4">
          {torrentsError && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>获取种子列表失败</AlertTitle>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>{torrentsError}</span>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => void handleManualRefresh()}
                >
                  重新加载
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {selectedHashes.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/50 px-3 py-2">
              <div className="flex items-center gap-2 text-sm">
                <CheckCircle2Icon className="size-4 text-primary" />
                <span>
                  已选择{" "}
                  <strong className="font-mono tabular-nums">
                    {selectedHashes.size}
                  </strong>{" "}
                  个种子
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => void handleBatchAction("reannounce")}
                  disabled={batchAction !== null}
                >
                  {batchAction === "reannounce" ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <MegaphoneIcon data-icon="inline-start" />
                  )}
                  批量重新汇报
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleBatchAction("recheck")}
                  disabled={batchAction !== null}
                >
                  {batchAction === "recheck" ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <RotateCwIcon data-icon="inline-start" />
                  )}
                  批量重新校验
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedHashes(new Set())}
                  disabled={batchAction !== null}
                >
                  取消选择
                </Button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="flex flex-col gap-3 py-2">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="flex items-center gap-3">
                  <Skeleton className="size-4" />
                  <Skeleton className="h-5 flex-1" />
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-16" />
                </div>
              ))}
            </div>
          ) : filteredTorrents.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <InboxIcon />
                </EmptyMedia>
                <EmptyTitle>
                  {torrents.length === 0
                    ? "当前实例暂无种子"
                    : "没有匹配的种子任务"}
                </EmptyTitle>
                <EmptyDescription>
                  {torrents.length === 0
                    ? "可以通过右上角「派发种子」向该 qBittorrent 实例添加下载任务。"
                    : "尝试调整搜索关键词或切换状态筛选条件。"}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                {torrents.length === 0 && isValidId ? (
                  <Button
                    size="sm"
                    render={
                      <Link to={`/instances/${instanceId}/torrents/add`} />
                    }
                    nativeButton={false}
                  >
                    <PlusIcon data-icon="inline-start" />
                    派发种子
                  </Button>
                ) : (
                  (searchQuery || stateFilter !== "all") && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSearchQuery("")
                        setStateFilter("all")
                      }}
                    >
                      重置筛选条件
                    </Button>
                  )
                )}
              </EmptyContent>
            </Empty>
          ) : (
            <>
              <div className="flex flex-col gap-3 md:hidden">
                <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2 text-xs">
                  <label className="flex cursor-pointer items-center gap-2 font-medium">
                    <Checkbox
                      aria-label="全选当前筛选结果"
                      checked={allFilteredSelected}
                      indeterminate={someFilteredSelected}
                      onCheckedChange={(checked) =>
                        handleToggleSelectAll(Boolean(checked))
                      }
                    />
                    <span>全选当前筛选 ({filteredTorrents.length})</span>
                  </label>
                  <span className="font-mono text-muted-foreground tabular-nums">
                    已选 {selectedHashes.size}
                  </span>
                </div>

                {filteredTorrents.map((torrent) => {
                  const pct = Math.min(
                    100,
                    Math.max(0, (torrent.progress ?? 0) * 100)
                  )
                  const isSelected = selectedHashes.has(torrent.hash)
                  const pending = rowPendingMap[torrent.hash]

                  return (
                    <div
                      key={torrent.hash}
                      className={cn(
                        "flex flex-col gap-3 rounded-lg border p-3 text-sm transition-colors",
                        isSelected && "border-primary/50 bg-muted/40"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <Checkbox
                            className="mt-0.5"
                            aria-label={`选择 ${torrent.name}`}
                            checked={isSelected}
                            onCheckedChange={(checked) =>
                              handleToggleRow(torrent.hash, Boolean(checked))
                            }
                          />
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="line-clamp-2 font-medium break-all">
                              {torrent.name}
                            </span>
                            <span className="font-mono text-xs text-muted-foreground tabular-nums">
                              {torrent.hash.slice(0, 8)} ·{" "}
                              {formatBytes(torrent.size)} · 分享率{" "}
                              {formatRatio(torrent.ratio)}
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0">
                          {renderTorrentStateBadge(torrent.state)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Progress value={pct} max={100} className="flex-1" />
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                          {pct.toFixed(1)}%
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                        <div className="flex items-center gap-1.5 text-status-info">
                          <ArrowDownIcon className="size-3.5 shrink-0" />
                          <span>{formatSpeed(torrent.dlspeed)}</span>
                        </div>
                        <div className="flex items-center justify-end gap-1.5 text-status-success">
                          <ArrowUpIcon className="size-3.5 shrink-0" />
                          <span>{formatSpeed(torrent.upspeed)}</span>
                        </div>
                        <div className="text-muted-foreground">
                          S {formatSeedPeer(torrent.num_seeds, torrent.num_complete)}{" "}
                          · P{" "}
                          {formatSeedPeer(
                            torrent.num_leechs,
                            torrent.num_incomplete
                          )}
                        </div>
                        <div className="text-right text-muted-foreground">
                          收 {formatBytes(torrent.downloaded)} / 发{" "}
                          {formatBytes(torrent.uploaded)}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-2">
                        <Button
                          variant="outline"
                          size="xs"
                          disabled={Boolean(pending)}
                          onClick={() =>
                            void handleSingleAction(torrent, "reannounce")
                          }
                        >
                          {pending === "reannounce" ? (
                            <Spinner data-icon="inline-start" />
                          ) : (
                            <MegaphoneIcon data-icon="inline-start" />
                          )}
                          汇报
                        </Button>
                        <Button
                          variant="outline"
                          size="xs"
                          disabled={Boolean(pending)}
                          onClick={() =>
                            void handleSingleAction(torrent, "recheck")
                          }
                        >
                          {pending === "recheck" ? (
                            <Spinner data-icon="inline-start" />
                          ) : (
                            <RotateCwIcon data-icon="inline-start" />
                          )}
                          校验
                        </Button>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => handleOpenProperties(torrent)}
                        >
                          <FileTextIcon data-icon="inline-start" />
                          详情
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          aria-label="全选当前筛选结果"
                          checked={allFilteredSelected}
                          indeterminate={someFilteredSelected}
                          onCheckedChange={(checked) =>
                            handleToggleSelectAll(Boolean(checked))
                          }
                        />
                      </TableHead>
                      <TableHead>名称 / Hash</TableHead>
                      <TableHead>大小</TableHead>
                      <TableHead>进度</TableHead>
                      <TableHead>下载 / 上传速率</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>做种 / 下载者</TableHead>
                      <TableHead>已下载 / 已上传</TableHead>
                      <TableHead className="text-right">分享率</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredTorrents.map((torrent) => {
                      const pct = Math.min(
                        100,
                        Math.max(0, (torrent.progress ?? 0) * 100)
                      )
                      const isSelected = selectedHashes.has(torrent.hash)
                      const pending = rowPendingMap[torrent.hash]

                      return (
                        <TableRow
                          key={torrent.hash}
                          data-state={isSelected ? "selected" : undefined}
                        >
                          <TableCell>
                            <Checkbox
                              aria-label={`选择 ${torrent.name}`}
                              checked={isSelected}
                              onCheckedChange={(checked) =>
                                handleToggleRow(torrent.hash, Boolean(checked))
                              }
                            />
                          </TableCell>

                          <TableCell className="max-w-xs">
                            <div className="flex flex-col gap-0.5">
                              <span
                                className="truncate font-medium"
                                title={torrent.name}
                              >
                                {torrent.name}
                              </span>
                              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                {torrent.hash.slice(0, 8)}
                              </span>
                            </div>
                          </TableCell>

                          <TableCell className="font-mono text-xs tabular-nums">
                            {formatBytes(torrent.size)}
                          </TableCell>

                          <TableCell>
                            <div className="flex min-w-28 items-center gap-2">
                              <Progress value={pct} max={100} className="w-16" />
                              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                {pct.toFixed(1)}%
                              </span>
                            </div>
                          </TableCell>

                          <TableCell className="font-mono text-xs tabular-nums">
                            <div className="flex flex-col gap-0.5">
                              <span className="text-status-info">
                                ↓ {formatSpeed(torrent.dlspeed)}
                              </span>
                              <span className="text-status-success">
                                ↑ {formatSpeed(torrent.upspeed)}
                              </span>
                            </div>
                          </TableCell>

                          <TableCell>
                            {renderTorrentStateBadge(torrent.state)}
                          </TableCell>

                          <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                            <div className="flex flex-col gap-0.5">
                              <span>
                                S{" "}
                                {formatSeedPeer(
                                  torrent.num_seeds,
                                  torrent.num_complete
                                )}
                              </span>
                              <span>
                                P{" "}
                                {formatSeedPeer(
                                  torrent.num_leechs,
                                  torrent.num_incomplete
                                )}
                              </span>
                            </div>
                          </TableCell>

                          <TableCell className="font-mono text-xs tabular-nums">
                            <div className="flex flex-col gap-0.5">
                              <span>{formatBytes(torrent.downloaded)}</span>
                              <span className="text-muted-foreground">
                                {formatBytes(torrent.uploaded)}
                              </span>
                            </div>
                          </TableCell>

                          <TableCell className="text-right font-mono text-xs font-medium tabular-nums">
                            {formatRatio(torrent.ratio)}
                          </TableCell>

                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      variant="ghost"
                                      size="icon-xs"
                                      disabled={Boolean(pending)}
                                      onClick={() =>
                                        void handleSingleAction(
                                          torrent,
                                          "reannounce"
                                        )
                                      }
                                      aria-label="单独汇报"
                                    />
                                  }
                                >
                                  {pending === "reannounce" ? (
                                    <Spinner />
                                  ) : (
                                    <MegaphoneIcon />
                                  )}
                                </TooltipTrigger>
                                <TooltipContent>重新汇报 Tracker</TooltipContent>
                              </Tooltip>

                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      variant="ghost"
                                      size="icon-xs"
                                      disabled={Boolean(pending)}
                                      onClick={() =>
                                        void handleSingleAction(torrent, "recheck")
                                      }
                                      aria-label="单独校验"
                                    />
                                  }
                                >
                                  {pending === "recheck" ? (
                                    <Spinner />
                                  ) : (
                                    <RotateCwIcon />
                                  )}
                                </TooltipTrigger>
                                <TooltipContent>重新校验本地文件</TooltipContent>
                              </Tooltip>

                              <Button
                                variant="outline"
                                size="xs"
                                onClick={() => handleOpenProperties(torrent)}
                              >
                                <FileTextIcon data-icon="inline-start" />
                                详情
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* 种子属性 Sheet */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent className="overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle className="pr-6">
              {activeTorrent?.name ?? "种子属性详情"}
            </SheetTitle>
            <SheetDescription className="font-mono text-xs break-all">
              Hash: {activeTorrent?.hash ?? "-"}
            </SheetDescription>
          </SheetHeader>

          <div className="flex flex-col gap-4 px-4 pb-6">
            <Separator />

            {propertiesLoading ? (
              <div className="flex flex-col gap-3">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div key={idx} className="flex flex-col gap-1.5">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-5 w-full" />
                  </div>
                ))}
              </div>
            ) : propertiesError ? (
              <Alert variant="destructive">
                <AlertCircleIcon />
                <AlertTitle>加载属性失败</AlertTitle>
                <AlertDescription className="flex flex-col gap-2">
                  <span>{propertiesError}</span>
                  {activeTorrent && (
                    <Button
                      variant="outline"
                      size="xs"
                      className="w-fit"
                      onClick={() => void loadProperties(activeTorrent)}
                    >
                      重试
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            ) : properties ? (
              <div className="flex flex-col divide-y">
                <PropertyRow
                  label="保存路径"
                  value={properties.save_path || "-"}
                  mono
                />
                <PropertyRow
                  label="下载路径"
                  value={properties.download_path || "-"}
                  mono
                />
                <div className="grid grid-cols-2 gap-4">
                  <PropertyRow
                    label="分片大小"
                    value={formatBytes(properties.piece_size)}
                    mono
                  />
                  <PropertyRow
                    label="已完成分片 / 总数"
                    value={`${properties.pieces_have} / ${properties.pieces_num}`}
                    mono
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <PropertyRow
                    label="种子大小 / 总大小"
                    value={`${formatBytes(properties.torrent_size)} / ${formatBytes(properties.total_size)}`}
                    mono
                  />
                  <PropertyRow
                    label="磁盘剩余空间"
                    value={formatBytes(properties.free_space_on_disk)}
                    mono
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <PropertyRow
                    label="做种数（已连接 / 总计）"
                    value={`${properties.nb_seeds} / ${properties.total_seeds}`}
                    mono
                  />
                  <PropertyRow
                    label="下载者（已连接 / 总计）"
                    value={`${properties.nb_leechs} / ${properties.total_leechs}`}
                    mono
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <PropertyRow
                    label="已下载 / 已上传"
                    value={`${formatBytes(properties.downloaded)} / ${formatBytes(properties.uploaded)}`}
                    mono
                  />
                  <PropertyRow
                    label="创建时间"
                    value={
                      properties.creation_date
                        ? formatBeijingTime(
                            new Date(properties.creation_date * 1000)
                          )
                        : "-"
                    }
                    mono
                  />
                </div>
                <PropertyRow
                  label="备注"
                  value={properties.comment || "-"}
                />
              </div>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </AppShell>
  )
}
