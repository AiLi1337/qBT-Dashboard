import * as React from "react"
import { Link } from "react-router-dom"
import { cn } from "cn"
import {
  AlertCircleIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  EyeIcon,
  EyeOffIcon,
  ListFilterIcon,
  PlayIcon,
  PlugZapIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SearchIcon,
  ServerIcon,
  SettingsIcon,
  Trash2Icon,
} from "lucide-react"

import {
  createInstance,
  deleteInstance,
  fetchInstances,
  fetchTransferInfo,
  recheckAll,
  runNow,
  testConnection,
  type QBInstance,
  type TransferInfo,
} from "@/lib/api"
import { formatBeijingTime, formatBytes, formatSpeed } from "@/lib/format"
import { AppShell } from "@/components/layout/AppShell"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

type StatusFilter = "all" | "ok" | "error" | "disabled"

interface TransferState {
  loading: boolean
  data: TransferInfo | null
  failed: boolean
}

interface CreateFormState {
  name: string
  base_url: string
  username: string
  password: string
  interval_minutes: string
  request_timeout_seconds: string
  retry_count: string
  verify_tls: boolean
  enabled: boolean
  reannounce_enabled: boolean
}

const DEFAULT_CREATE_FORM: CreateFormState = {
  name: "",
  base_url: "",
  username: "",
  password: "",
  interval_minutes: "60",
  request_timeout_seconds: "15",
  retry_count: "3",
  verify_tls: false,
  enabled: true,
  reannounce_enabled: true,
}

const TRANSFER_POLL_MS = 60_000

function getInstanceStatusKey(item: QBInstance): Exclude<StatusFilter, "all"> | "unchecked" {
  if (!item.enabled) return "disabled"
  if (item.last_status === "ok") return "ok"
  if (item.last_status === "error") return "error"
  return "unchecked"
}

function InstanceStatusBadge({ item }: { item: QBInstance }) {
  const statusKey = getInstanceStatusKey(item)
  if (statusKey === "disabled") {
    return <Badge variant="secondary">停用</Badge>
  }
  if (statusKey === "ok") {
    return (
      <Badge
        variant="outline"
        className="border-status-success/40 bg-status-success/10 text-status-success"
      >
        正常
      </Badge>
    )
  }
  if (statusKey === "error") {
    return <Badge variant="destructive">异常</Badge>
  }
  return <Badge variant="outline">未检测</Badge>
}

export default function InstancesPage() {
  const [instances, setInstances] = React.useState<QBInstance[]>([])
  const [loading, setLoading] = React.useState(true)
  const [refreshing, setRefreshing] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)

  const [searchQuery, setSearchQuery] = React.useState("")
  const [filter, setFilter] = React.useState<StatusFilter>("all")

  const [transferMap, setTransferMap] = React.useState<Record<number, TransferState>>({})

  const [createOpen, setCreateOpen] = React.useState(false)
  const [createForm, setCreateForm] = React.useState<CreateFormState>(DEFAULT_CREATE_FORM)
  const [showCreatePassword, setShowCreatePassword] = React.useState(false)
  const [createError, setCreateError] = React.useState<string | null>(null)
  const [creating, setCreating] = React.useState(false)

  const [runningIds, setRunningIds] = React.useState<Record<number, boolean>>({})
  const [testingIds, setTestingIds] = React.useState<Record<number, boolean>>({})
  const [recheckingIds, setRecheckingIds] = React.useState<Record<number, boolean>>({})

  const [deleteTarget, setDeleteTarget] = React.useState<QBInstance | null>(null)
  const [deleting, setDeleting] = React.useState(false)

  const isMountedRef = React.useRef(true)
  React.useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  const loadAllTransferInfo = React.useCallback(
    async (list: QBInstance[], showLoading = false) => {
      if (list.length === 0) return

      if (showLoading) {
        setTransferMap((prev) => {
          const next = { ...prev }
          for (const item of list) {
            next[item.id] = {
              loading: true,
              data: prev[item.id]?.data ?? null,
              failed: false,
            }
          }
          return next
        })
      }

      await Promise.allSettled(
        list.map(async (item) => {
          try {
            const info = await fetchTransferInfo(item.id)
            if (!isMountedRef.current) return
            setTransferMap((prev) => ({
              ...prev,
              [item.id]: { loading: false, data: info, failed: false },
            }))
          } catch {
            if (!isMountedRef.current) return
            setTransferMap((prev) => ({
              ...prev,
              [item.id]: {
                loading: false,
                data: prev[item.id]?.data ?? null,
                failed: true,
              },
            }))
          }
        })
      )
    },
    []
  )

  const loadInstances = React.useCallback(
    async (showInitialSkeleton = false) => {
      if (showInitialSkeleton) {
        setLoading(true)
      } else {
        setRefreshing(true)
      }
      setLoadError(null)
      try {
        const list = await fetchInstances()
        if (!isMountedRef.current) return list
        setInstances(list)
        void loadAllTransferInfo(list, showInitialSkeleton)
        return list
      } catch (err) {
        if (!isMountedRef.current) return []
        const msg = err instanceof Error ? err.message : "加载实例列表失败"
        setLoadError(msg)
        return []
      } finally {
        if (isMountedRef.current) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [loadAllTransferInfo]
  )

  React.useEffect(() => {
    let cancelled = false
    async function init() {
      try {
        const list = await fetchInstances()
        if (cancelled) return
        setInstances(list)
        setLoadError(null)
        void loadAllTransferInfo(list, true)
      } catch (err) {
        if (cancelled) return
        const msg = err instanceof Error ? err.message : "加载实例列表失败"
        setLoadError(msg)
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }
    void init()
    return () => {
      cancelled = true
    }
  }, [loadAllTransferInfo])

  const instancesRef = React.useRef(instances)
  React.useEffect(() => {
    instancesRef.current = instances
  }, [instances])

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      if (instancesRef.current.length === 0) return
      void loadAllTransferInfo(instancesRef.current, false)
    }, TRANSFER_POLL_MS)
    return () => window.clearInterval(timer)
  }, [loadAllTransferInfo])

  const statusCounts = React.useMemo(() => {
    let ok = 0
    let error = 0
    let disabled = 0
    for (const item of instances) {
      const key = getInstanceStatusKey(item)
      if (key === "ok") ok += 1
      else if (key === "error") error += 1
      else if (key === "disabled") disabled += 1
    }
    return {
      all: instances.length,
      ok,
      error,
      disabled,
    }
  }, [instances])

  const filteredInstances = React.useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase()
    return instances.filter((item) => {
      if (filter !== "all") {
        const statusKey = getInstanceStatusKey(item)
        if (statusKey !== filter) return false
      }
      if (!keyword) return true
      return (
        item.name.toLowerCase().includes(keyword) ||
        item.base_url.toLowerCase().includes(keyword)
      )
    })
  }, [filter, instances, searchQuery])

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (creating) return

    const name = createForm.name.trim()
    const baseUrl = createForm.base_url.trim()
    const username = createForm.username.trim()
    const password = createForm.password

    if (!name || !baseUrl || !username || !password) {
      setCreateError("请完整填写节点名称、服务地址、用户名和密码")
      return
    }

    const intervalMinutes = Number(createForm.interval_minutes)
    const timeoutSeconds = Number(createForm.request_timeout_seconds)
    const retryCount = Number(createForm.retry_count)

    if (
      !Number.isInteger(intervalMinutes) ||
      intervalMinutes < 1 ||
      !Number.isInteger(timeoutSeconds) ||
      timeoutSeconds < 1 ||
      !Number.isInteger(retryCount) ||
      retryCount < 0
    ) {
      setCreateError("汇报间隔与超时时间必须为正整数，重试次数不能小于 0")
      return
    }

    setCreateError(null)
    setCreating(true)
    try {
      const created = await createInstance({
        name,
        base_url: baseUrl,
        username,
        password,
        interval_minutes: intervalMinutes,
        request_timeout_seconds: timeoutSeconds,
        retry_count: retryCount,
        verify_tls: createForm.verify_tls,
        enabled: createForm.enabled,
        reannounce_enabled: createForm.reannounce_enabled,
      })
      toast.add({
        title: "节点已创建",
        description: `已添加实例「${created.name}」`,
        type: "success",
      })
      setCreateForm(DEFAULT_CREATE_FORM)
      setShowCreatePassword(false)
      setCreateOpen(false)
      await loadInstances(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : "创建节点失败"
      setCreateError(msg)
      toast.add({
        title: "创建节点失败",
        description: msg,
        type: "error",
      })
    } finally {
      setCreating(false)
    }
  }

  const handleRunNow = async (item: QBInstance) => {
    if (runningIds[item.id]) return
    setRunningIds((prev) => ({ ...prev, [item.id]: true }))
    try {
      const res = await runNow(item.id)
      toast.add({
        title: `「${item.name}」汇报完成`,
        description: `已处理 ${res.torrent_count} 个种子`,
        type: "success",
      })
      await loadInstances(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : "立即汇报失败"
      toast.add({
        title: `「${item.name}」汇报失败`,
        description: msg,
        type: "error",
      })
      await loadInstances(false)
    } finally {
      setRunningIds((prev) => ({ ...prev, [item.id]: false }))
    }
  }

  const handleTestConnection = async (item: QBInstance) => {
    if (testingIds[item.id]) return
    setTestingIds((prev) => ({ ...prev, [item.id]: true }))
    try {
      const res = await testConnection(item.id)
      const ok = res.reachable && res.authenticated
      toast.add({
        title: ok ? `「${item.name}」连接正常` : `「${item.name}」连接异常`,
        description: res.message,
        type: ok ? "success" : "error",
      })
      await loadInstances(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : "连接测试失败"
      toast.add({
        title: `「${item.name}」连接测试失败`,
        description: msg,
        type: "error",
      })
      await loadInstances(false)
    } finally {
      setTestingIds((prev) => ({ ...prev, [item.id]: false }))
    }
  }

  const handleRecheckAll = async (item: QBInstance) => {
    if (recheckingIds[item.id]) return
    setRecheckingIds((prev) => ({ ...prev, [item.id]: true }))
    try {
      const res = await recheckAll(item.id)
      toast.add({
        title: `「${item.name}」已触发强制校验`,
        description: `已提交 ${res.torrent_count} 个种子进行校验`,
        type: "success",
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : "强制校验失败"
      toast.add({
        title: `「${item.name}」强制校验失败`,
        description: msg,
        type: "error",
      })
    } finally {
      setRecheckingIds((prev) => ({ ...prev, [item.id]: false }))
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    try {
      await deleteInstance(deleteTarget.id)
      toast.add({
        title: "节点已删除",
        description: `已移除实例「${deleteTarget.name}」`,
        type: "success",
      })
      setDeleteTarget(null)
      await loadInstances(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : "删除节点失败"
      toast.add({
        title: "删除节点失败",
        description: msg,
        type: "error",
      })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <AppShell
      title="实例节点"
      breadcrumbs={[{ label: "仪表盘", href: "/" }]}
      headerActions={
        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadInstances(false)}
          disabled={loading || refreshing}
        >
          {refreshing ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <RefreshCwIcon data-icon="inline-start" />
          )}
          刷新
        </Button>
      }
    >
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open)
          if (!open) {
            setCreateError(null)
          }
        }}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
            <InputGroup className="w-full sm:max-w-xs">
              <InputGroupAddon align="inline-start">
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索节点名称或地址..."
                aria-label="搜索节点"
              />
            </InputGroup>

            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={1}
              value={[filter]}
              onValueChange={(v) =>
                setFilter((v[0] as StatusFilter | undefined) ?? "all")
              }
              aria-label="状态筛选"
              className="flex-wrap"
            >
              <ToggleGroupItem value="all">全部 ({statusCounts.all})</ToggleGroupItem>
              <ToggleGroupItem value="ok">正常 ({statusCounts.ok})</ToggleGroupItem>
              <ToggleGroupItem value="error">
                异常 ({statusCounts.error})
              </ToggleGroupItem>
              <ToggleGroupItem value="disabled">
                停用 ({statusCounts.disabled})
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <DialogTrigger render={<Button size="sm" className="w-full sm:w-auto" />}>
            <PlusIcon data-icon="inline-start" />
            新增节点
          </DialogTrigger>
        </div>

        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>新增实例节点</DialogTitle>
            <DialogDescription>
              配置 qBittorrent WebUI 连接信息与自动重新汇报策略。
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleCreateSubmit(e)} className="flex flex-col gap-5">
            {createError && (
              <Alert variant="destructive">
                <AlertCircleIcon />
                <AlertTitle>提交失败</AlertTitle>
                <AlertDescription>{createError}</AlertDescription>
              </Alert>
            )}

            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="create-name">节点名称</FieldLabel>
                <Input
                  id="create-name"
                  value={createForm.name}
                  onChange={(e) =>
                    setCreateForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="例如：主节点 / Seedbox-01"
                  required
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="create-base-url">服务地址</FieldLabel>
                <Input
                  id="create-base-url"
                  value={createForm.base_url}
                  onChange={(e) =>
                    setCreateForm((prev) => ({ ...prev, base_url: e.target.value }))
                  }
                  placeholder="http://127.0.0.1:8080"
                  required
                />
              </Field>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="create-username">用户名</FieldLabel>
                  <Input
                    id="create-username"
                    value={createForm.username}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        username: e.target.value,
                      }))
                    }
                    placeholder="admin"
                    autoComplete="username"
                    required
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="create-password">密码</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="create-password"
                      type={showCreatePassword ? "text" : "password"}
                      value={createForm.password}
                      onChange={(e) =>
                        setCreateForm((prev) => ({
                          ...prev,
                          password: e.target.value,
                        }))
                      }
                      placeholder="输入 WebUI 密码"
                      autoComplete="new-password"
                      required
                    />
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        size="icon-xs"
                        aria-label={showCreatePassword ? "隐藏密码" : "显示密码"}
                        onClick={() => setShowCreatePassword((v) => !v)}
                      >
                        {showCreatePassword ? <EyeOffIcon /> : <EyeIcon />}
                      </InputGroupButton>
                    </InputGroupAddon>
                  </InputGroup>
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor="create-interval">汇报间隔 (分钟)</FieldLabel>
                  <Input
                    id="create-interval"
                    type="number"
                    min={1}
                    value={createForm.interval_minutes}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        interval_minutes: e.target.value,
                      }))
                    }
                    required
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="create-timeout">请求超时 (秒)</FieldLabel>
                  <Input
                    id="create-timeout"
                    type="number"
                    min={1}
                    value={createForm.request_timeout_seconds}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        request_timeout_seconds: e.target.value,
                      }))
                    }
                    required
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="create-retry">失败重试次数</FieldLabel>
                  <Input
                    id="create-retry"
                    type="number"
                    min={0}
                    value={createForm.retry_count}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        retry_count: e.target.value,
                      }))
                    }
                    required
                  />
                </Field>
              </div>
            </FieldGroup>

            <FieldSet>
              <FieldLegend variant="label">调度与安全选项</FieldLegend>
              <FieldGroup className="gap-3">
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldLabel htmlFor="create-verify-tls">校验 TLS 证书</FieldLabel>
                    <FieldDescription>
                      内网自签名 HTTPS 请保持关闭，公网有效证书可开启
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id="create-verify-tls"
                    checked={createForm.verify_tls}
                    onCheckedChange={(checked) =>
                      setCreateForm((prev) => ({ ...prev, verify_tls: checked }))
                    }
                  />
                </Field>

                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldLabel htmlFor="create-enabled">启用该节点</FieldLabel>
                    <FieldDescription>
                      停用后将暂停调度，但保留历史执行日志
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id="create-enabled"
                    checked={createForm.enabled}
                    onCheckedChange={(checked) =>
                      setCreateForm((prev) => ({ ...prev, enabled: checked }))
                    }
                  />
                </Field>

                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldLabel htmlFor="create-reannounce">开启自动汇报</FieldLabel>
                    <FieldDescription>
                      按设定间隔自动向 Tracker 发送重新汇报请求
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id="create-reannounce"
                    checked={createForm.reannounce_enabled}
                    onCheckedChange={(checked) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        reannounce_enabled: checked,
                      }))
                    }
                  />
                </Field>
              </FieldGroup>
            </FieldSet>

            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" disabled={creating} />}>
                取消
              </DialogClose>
              <Button type="submit" disabled={creating}>
                {creating && <Spinner data-icon="inline-start" />}
                保存并添加
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {loadError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>加载失败</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {[1, 2, 3, 4].map((idx) => (
            <Card key={idx}>
              <CardHeader>
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-56" />
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <Skeleton className="h-16 w-full" />
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              </CardContent>
              <CardFooter className="gap-2">
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-7 w-20" />
              </CardFooter>
            </Card>
          ))}
        </div>
      ) : filteredInstances.length === 0 ? (
        <Empty className="border py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ServerIcon />
            </EmptyMedia>
            <EmptyTitle>
              {instances.length === 0 ? "暂无实例节点" : "没有匹配的实例节点"}
            </EmptyTitle>
            <EmptyDescription>
              {instances.length === 0
                ? "添加你的第一个 qBittorrent 实例节点，开始管理种子与自动汇报。"
                : "尝试更换搜索关键词或切换状态筛选条件。"}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            {instances.length === 0 ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <PlusIcon data-icon="inline-start" />
                新增节点
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery("")
                  setFilter("all")
                }}
              >
                重置筛选
              </Button>
            )}
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filteredInstances.map((item) => {
            const transfer = transferMap[item.id]
            const isRunning = Boolean(runningIds[item.id])
            const isTesting = Boolean(testingIds[item.id])
            const isRechecking = Boolean(recheckingIds[item.id])
            const transferInfo = transfer?.data
            const showTransferSkeleton = Boolean(transfer?.loading && !transferInfo)

            return (
              <Card key={item.id}>
                <CardHeader>
                  <CardTitle className="truncate">{item.name}</CardTitle>
                  <CardDescription className="truncate font-mono text-xs">
                    {item.base_url}
                  </CardDescription>
                  <CardAction className="flex items-center gap-1.5">
                    {!item.reannounce_enabled && (
                      <Badge variant="outline">自动汇报已关</Badge>
                    )}
                    <InstanceStatusBadge item={item} />
                  </CardAction>
                </CardHeader>

                <CardContent className="flex flex-col gap-4">
                  <div className="rounded-lg border bg-muted/30 p-3">
                    <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                      <span>实时流量</span>
                      <span className="font-mono">
                        {transferInfo?.connection_status
                          ? `连接: ${transferInfo.connection_status}`
                          : transfer?.failed
                            ? "状态不可用"
                            : "--"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <span className="text-xs text-muted-foreground">下载</span>
                        {showTransferSkeleton ? (
                          <Skeleton className="h-5 w-24" />
                        ) : (
                          <>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 font-mono text-sm font-medium tabular-nums [&_svg]:size-3.5",
                                transferInfo ? "text-status-info" : "text-muted-foreground"
                              )}
                            >
                              <ArrowDownIcon />
                              {transferInfo
                                ? formatSpeed(transferInfo.dl_info_speed)
                                : "--"}
                            </span>
                            <span className="font-mono text-xs tabular-nums text-muted-foreground">
                              累计:{" "}
                              {transferInfo
                                ? formatBytes(transferInfo.dl_info_data)
                                : "--"}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-col gap-1">
                        <span className="text-xs text-muted-foreground">上传</span>
                        {showTransferSkeleton ? (
                          <Skeleton className="h-5 w-24" />
                        ) : (
                          <>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 font-mono text-sm font-medium tabular-nums [&_svg]:size-3.5",
                                transferInfo
                                  ? "text-status-success"
                                  : "text-muted-foreground"
                              )}
                            >
                              <ArrowUpIcon />
                              {transferInfo
                                ? formatSpeed(transferInfo.up_info_speed)
                                : "--"}
                            </span>
                            <span className="font-mono text-xs tabular-nums text-muted-foreground">
                              累计:{" "}
                              {transferInfo
                                ? formatBytes(transferInfo.up_info_data)
                                : "--"}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-muted-foreground">qB 版本</span>
                      <span className="truncate font-mono font-medium">
                        {item.app_version || "-"}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-muted-foreground">WebAPI</span>
                      <span className="truncate font-mono font-medium">
                        {item.webapi_version || "-"}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-muted-foreground">汇报间隔</span>
                      <span className="font-mono font-medium">
                        {item.interval_minutes} 分钟
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-muted-foreground">最近执行</span>
                      <span className="truncate font-mono font-medium">
                        {formatBeijingTime(item.last_run_at)}
                      </span>
                    </div>
                  </div>

                  {item.last_error_message && (
                    <Alert variant="destructive">
                      <AlertCircleIcon />
                      <AlertTitle>最近错误</AlertTitle>
                      <AlertDescription className="break-all">
                        {item.last_error_message}
                      </AlertDescription>
                    </Alert>
                  )}
                </CardContent>

                <CardFooter className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="default"
                    size="sm"
                    render={<Link to={`/instances/${item.id}`} />}
                    nativeButton={false}
                  >
                    <ListFilterIcon data-icon="inline-start" />
                    查看种子
                  </Button>

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isRunning}
                          onClick={() => void handleRunNow(item)}
                        />
                      }
                    >
                      {isRunning ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <PlayIcon data-icon="inline-start" />
                      )}
                      立即汇报
                    </TooltipTrigger>
                    <TooltipContent>立即执行一次全量 Tracker 重新汇报</TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isTesting}
                          onClick={() => void handleTestConnection(item)}
                        />
                      }
                    >
                      {isTesting ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <PlugZapIcon data-icon="inline-start" />
                      )}
                      测试连接
                    </TooltipTrigger>
                    <TooltipContent>检测实例连通性与 WebUI 登录状态</TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isRechecking}
                          onClick={() => void handleRecheckAll(item)}
                        />
                      }
                    >
                      {isRechecking ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <RotateCcwIcon data-icon="inline-start" />
                      )}
                      强制校验
                    </TooltipTrigger>
                    <TooltipContent>对当前实例的全部种子触发重新校验</TooltipContent>
                  </Tooltip>

                  <Button
                    variant="outline"
                    size="sm"
                    render={<Link to={`/instances/${item.id}/torrents/add`} />}
                    nativeButton={false}
                  >
                    <PlusIcon data-icon="inline-start" />
                    派发种子
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    render={<Link to={`/instances/${item.id}/edit`} />}
                    nativeButton={false}
                  >
                    <SettingsIcon data-icon="inline-start" />
                    编辑配置
                  </Button>

                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setDeleteTarget(item)}
                  >
                    <Trash2Icon data-icon="inline-start" />
                    删除节点
                  </Button>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      )}

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeleteTarget(null)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除实例节点？</AlertDialogTitle>
            <AlertDialogDescription>
              即将删除实例「{deleteTarget?.name}」（{deleteTarget?.base_url}
              ），相关调度任务与关联执行日志将一并移除且不可恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {deleting && <Spinner data-icon="inline-start" />}
              确认删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  )
}
