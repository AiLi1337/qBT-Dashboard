import * as React from "react"
import { Link } from "react-router-dom"
import {
  ActivityIcon,
  AlertCircleIcon,
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BarChart3Icon,
  RefreshCwIcon,
  ServerIcon,
} from "lucide-react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"

import {
  fetchInstances,
  fetchRuns,
  fetchSummary,
  fetchTransferInfo,
  type DashboardSummary,
  type QBInstance,
  type ReannounceRun,
} from "@/lib/api"
import { formatBeijingTime, formatBytes, formatSpeed, maskUrlHost } from "@/lib/format"
import { AppShell } from "@/components/layout/AppShell"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

interface TransferAggregate {
  dlSpeed: number
  upSpeed: number
  dlData: number
  upData: number
  onlineTargetCount: number
  respondedCount: number
}

interface TrendBucket {
  bucket: string
  succeeded: number
  failed: number
}

const TRANSFER_REFRESH_MS = 60_000

const chartConfig = {
  succeeded: {
    label: "成功",
    color: "var(--status-success)",
  },
  failed: {
    label: "失败",
    color: "var(--status-danger)",
  },
} satisfies ChartConfig

function renderInstanceStatusBadge(instance: QBInstance) {
  if (!instance.enabled) {
    return <Badge variant="secondary">停用</Badge>
  }
  if (instance.last_status === "ok") {
    return (
      <Badge
        variant="outline"
        className="border-status-success/40 bg-status-success/10 text-status-success"
      >
        正常
      </Badge>
    )
  }
  if (instance.last_status === "error") {
    return <Badge variant="destructive">异常</Badge>
  }
  return (
    <Badge
      variant="outline"
      className="border-status-warning/40 bg-status-warning/10 text-status-warning"
    >
      未检测
    </Badge>
  )
}

function renderRunTriggerBadge(source: string) {
  if (source === "manual") {
    return <Badge variant="outline">手动</Badge>
  }
  if (source === "scheduled") {
    return <Badge variant="secondary">定时</Badge>
  }
  return <Badge variant="outline">{source}</Badge>
}

function renderRunStatusBadge(status: string) {
  if (status === "succeeded") {
    return (
      <Badge
        variant="outline"
        className="border-status-success/40 bg-status-success/10 text-status-success"
      >
        成功
      </Badge>
    )
  }
  if (status === "failed") {
    return <Badge variant="destructive">失败</Badge>
  }
  if (status === "running") {
    return (
      <Badge
        variant="outline"
        className="border-status-info/40 bg-status-info/10 text-status-info"
      >
        运行中
      </Badge>
    )
  }
  return <Badge variant="secondary">{status}</Badge>
}

function buildTrendBuckets(runs: ReannounceRun[]): TrendBucket[] {
  if (runs.length === 0) return []

  const parsed = runs
    .map((run) => {
      const formatted = formatBeijingTime(run.started_at)
      const datePart = formatted.slice(5, 10) // MM-DD
      const hourPart = formatted.slice(11, 13) // HH
      return {
        run,
        datePart,
        hourKey: `${datePart} ${hourPart}:00`,
        sortKey: formatted,
      }
    })
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey))

  const distinctDays = new Set(parsed.map((item) => item.datePart))
  const useDaily = distinctDays.size > 2

  const bucketMap = new Map<string, TrendBucket>()
  for (const item of parsed) {
    const key = useDaily ? item.datePart : item.hourKey
    const current = bucketMap.get(key) ?? {
      bucket: key,
      succeeded: 0,
      failed: 0,
    }
    if (item.run.status === "succeeded") {
      current.succeeded += 1
    } else if (item.run.status === "failed") {
      current.failed += 1
    }
    bucketMap.set(key, current)
  }

  return Array.from(bucketMap.values()).slice(-12)
}

export default function DashboardPage() {
  const [summary, setSummary] = React.useState<DashboardSummary | null>(null)
  const [instances, setInstances] = React.useState<QBInstance[]>([])
  const [runs, setRuns] = React.useState<ReannounceRun[]>([])
  const [loading, setLoading] = React.useState(true)
  const [refreshing, setRefreshing] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const [transfer, setTransfer] = React.useState<TransferAggregate>({
    dlSpeed: 0,
    upSpeed: 0,
    dlData: 0,
    upData: 0,
    onlineTargetCount: 0,
    respondedCount: 0,
  })
  const [transferLoading, setTransferLoading] = React.useState(true)

  const instancesRef = React.useRef<QBInstance[]>([])

  React.useEffect(() => {
    instancesRef.current = instances
  }, [instances])

  const loadTransferAggregate = React.useCallback(
    async (instanceList: QBInstance[]) => {
      const targets = instanceList.filter(
        (inst) => inst.enabled && inst.last_status !== "error"
      )
      if (targets.length === 0) {
        setTransfer({
          dlSpeed: 0,
          upSpeed: 0,
          dlData: 0,
          upData: 0,
          onlineTargetCount: 0,
          respondedCount: 0,
        })
        setTransferLoading(false)
        return
      }

      const settled = await Promise.allSettled(
        targets.map((inst) => fetchTransferInfo(inst.id))
      )

      let dlSpeed = 0
      let upSpeed = 0
      let dlData = 0
      let upData = 0
      let respondedCount = 0

      for (const result of settled) {
        if (result.status === "fulfilled") {
          respondedCount += 1
          dlSpeed += result.value.dl_info_speed || 0
          upSpeed += result.value.up_info_speed || 0
          dlData += result.value.dl_info_data || 0
          upData += result.value.up_info_data || 0
        }
      }

      setTransfer({
        dlSpeed,
        upSpeed,
        dlData,
        upData,
        onlineTargetCount: targets.length,
        respondedCount,
      })
      setTransferLoading(false)
    },
    []
  )

  const handleManualRefresh = React.useCallback(async () => {
    if (refreshing) return
    setRefreshing(true)
    setError(null)

    try {
      const [summaryData, instanceList, runsPage] = await Promise.all([
        fetchSummary(),
        fetchInstances(),
        fetchRuns({ page: 1, page_size: 50 }),
      ])
      setSummary(summaryData)
      setInstances(instanceList)
      setRuns(runsPage.items)
      setLoading(false)

      void loadTransferAggregate(instanceList)

      toast.add({
        title: "仪表盘数据已刷新",
        type: "success",
      })
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "加载仪表盘数据失败"
      setError(message)
      toast.add({
        title: "刷新失败",
        description: message,
        type: "error",
      })
    } finally {
      setRefreshing(false)
    }
  }, [loadTransferAggregate, refreshing])

  React.useEffect(() => {
    let active = true
    Promise.all([
      fetchSummary(),
      fetchInstances(),
      fetchRuns({ page: 1, page_size: 50 }),
    ])
      .then(([summaryData, instanceList, runsPage]) => {
        if (!active) return
        setSummary(summaryData)
        setInstances(instanceList)
        setRuns(runsPage.items)
        setError(null)
        setLoading(false)
        void loadTransferAggregate(instanceList)
      })
      .catch((err) => {
        if (!active) return
        const message =
          err instanceof Error ? err.message : "加载仪表盘数据失败"
        setError(message)
        setLoading(false)
        setTransferLoading(false)
      })

    return () => {
      active = false
    }
  }, [loadTransferAggregate])

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      if (instancesRef.current.length > 0) {
        void loadTransferAggregate(instancesRef.current)
      }
    }, TRANSFER_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [loadTransferAggregate])

  const instanceNameMap = React.useMemo(() => {
    const map = new Map<number, string>()
    for (const inst of instances) {
      map.set(inst.id, inst.name)
    }
    return map
  }, [instances])

  const totalInstances = summary?.total_instances ?? instances.length
  const enabledInstances =
    summary?.enabled_instances ??
    instances.filter((inst) => inst.enabled).length
  const enabledPercent =
    totalInstances > 0
      ? Math.round((enabledInstances / totalInstances) * 100)
      : 0

  const reannounceCount = React.useMemo(
    () => instances.filter((inst) => inst.reannounce_enabled).length,
    [instances]
  )
  const reannouncePercent =
    instances.length > 0
      ? Math.round((reannounceCount / instances.length) * 100)
      : 0

  const runStats = React.useMemo(() => {
    const total = runs.length
    const succeeded = runs.filter((r) => r.status === "succeeded").length
    const failed = runs.filter((r) => r.status === "failed").length
    const successRate = total > 0 ? Math.round((succeeded / total) * 100) : 0
    return { total, succeeded, failed, successRate }
  }, [runs])

  const trendData = React.useMemo(() => buildTrendBuckets(runs), [runs])
  const recentRuns = React.useMemo(() => runs.slice(0, 10), [runs])

  return (
    <AppShell
      title="编排总览"
      breadcrumbs={[{ label: "仪表盘" }]}
      headerActions={
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleManualRefresh()}
            disabled={refreshing}
          >
            {refreshing ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <RefreshCwIcon data-icon="inline-start" />
            )}
            刷新
          </Button>
          <Button
            render={<Link to="/instances" />}
            nativeButton={false}
            variant="outline"
            size="sm"
          >
            <ServerIcon data-icon="inline-start" />
            管理节点
          </Button>
        </>
      }
    >
      {error && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>数据加载失败</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader>
            <CardDescription>实例启用率</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {loading ? <Skeleton className="h-8 w-24" /> : `${enabledPercent}%`}
            </CardTitle>
            <CardAction>
              {loading ? (
                <Skeleton className="h-5 w-14" />
              ) : (
                <Badge variant="secondary" className="tabular-nums">
                  {enabledInstances}/{totalInstances}
                </Badge>
              )}
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {loading ? (
              <Skeleton className="h-6 w-full" />
            ) : (
              <>
                <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                  <span>
                    已启用 {enabledInstances} / {totalInstances} 个节点
                  </span>
                  <span>{enabledPercent}%</span>
                </div>
                <Progress value={enabledPercent} aria-label="实例启用率" />
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>汇报调度覆盖</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {loading ? (
                <Skeleton className="h-8 w-24" />
              ) : (
                `${reannouncePercent}%`
              )}
            </CardTitle>
            <CardAction>
              {loading ? (
                <Skeleton className="h-5 w-14" />
              ) : (
                <Badge variant="secondary" className="tabular-nums">
                  {reannounceCount}/{instances.length}
                </Badge>
              )}
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {loading ? (
              <Skeleton className="h-6 w-full" />
            ) : (
              <>
                <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                  <span>
                    开启自动汇报 {reannounceCount} / {instances.length}
                  </span>
                  <span>{reannouncePercent}%</span>
                </div>
                <Progress value={reannouncePercent} aria-label="汇报调度覆盖" />
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>近期任务成功率</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {loading ? (
                <Skeleton className="h-8 w-24" />
              ) : runStats.total > 0 ? (
                `${runStats.successRate}%`
              ) : (
                "--"
              )}
            </CardTitle>
            <CardAction>
              {loading ? (
                <Skeleton className="h-5 w-14" />
              ) : (
                <Badge
                  variant={runStats.failed > 0 ? "destructive" : "secondary"}
                >
                  {runStats.failed} 失败
                </Badge>
              )}
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {loading ? (
              <Skeleton className="h-6 w-full" />
            ) : (
              <>
                <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                  <span>
                    成功 {runStats.succeeded} / {runStats.total} 次
                  </span>
                  <span>
                    历史总计 {summary?.recent_runs ?? runStats.total} 次
                  </span>
                </div>
                <Progress
                  value={runStats.successRate}
                  aria-label="近期任务成功率"
                />
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>编队实时流量聚合</CardDescription>
            <CardTitle className="text-base font-semibold tabular-nums">
              {transferLoading ? (
                <Skeleton className="h-7 w-40" />
              ) : (
                <div className="flex flex-wrap items-center gap-3 font-mono text-sm">
                  <span className="inline-flex items-center gap-1 text-status-info">
                    <ArrowDownIcon className="size-3.5" />
                    {formatSpeed(transfer.dlSpeed)}
                  </span>
                  <span className="inline-flex items-center gap-1 text-status-success">
                    <ArrowUpIcon className="size-3.5" />
                    {formatSpeed(transfer.upSpeed)}
                  </span>
                </div>
              )}
            </CardTitle>
            <CardAction>
              {transferLoading ? (
                <Skeleton className="h-5 w-12" />
              ) : (
                <Badge variant="outline" className="tabular-nums">
                  {transfer.respondedCount}/{transfer.onlineTargetCount} 在线
                </Badge>
              )}
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-1.5">
            {transferLoading ? (
              <Skeleton className="h-9 w-full" />
            ) : (
              <div className="flex flex-col gap-1 text-xs text-muted-foreground tabular-nums">
                <div className="flex items-center justify-between">
                  <span>累计下载</span>
                  <span className="font-mono text-foreground">
                    {formatBytes(transfer.dlData)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>累计上传</span>
                  <span className="font-mono text-foreground">
                    {formatBytes(transfer.upData)}
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>近期执行趋势</CardTitle>
          <CardDescription>
            基于最近 {runs.length} 条汇报执行记录按时间桶统计成功与失败次数
          </CardDescription>
          <CardAction>
            <Button
              render={<Link to="/runs" />}
              nativeButton={false}
              variant="ghost"
              size="sm"
            >
              执行日志
              <ArrowRightIcon data-icon="inline-end" />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-64 w-full" />
          ) : trendData.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BarChart3Icon />
                </EmptyMedia>
                <EmptyTitle>暂无执行记录</EmptyTitle>
                <EmptyDescription>
                  当调度器触发自动汇报或手动执行汇报后，此处将展示成功与失败趋势图表。
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ChartContainer config={chartConfig} className="h-64 w-full">
              <BarChart data={trendData} margin={{ left: -12, right: 12 }}>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="bucket"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar
                  dataKey="succeeded"
                  stackId="runs"
                  fill="var(--color-succeeded)"
                  radius={[0, 0, 4, 4]}
                />
                <Bar
                  dataKey="failed"
                  stackId="runs"
                  fill="var(--color-failed)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>实例编队</CardTitle>
            <CardDescription>
              所有已配置的 qBittorrent 节点状态、汇报间隔与异常诊断
            </CardDescription>
            <CardAction>
              <Button
                render={<Link to="/instances" />}
                nativeButton={false}
                variant="ghost"
                size="sm"
              >
                全部节点
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex flex-col gap-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : instances.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <ServerIcon />
                  </EmptyMedia>
                  <EmptyTitle>暂无实例节点</EmptyTitle>
                  <EmptyDescription>
                    请前往节点管理页面添加第一个 qBittorrent 实例。
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    render={<Link to="/instances" />}
                    nativeButton={false}
                    size="sm"
                  >
                    添加节点
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              <>
                <div className="flex flex-col gap-2 md:hidden">
                  {instances.map((inst) => (
                    <div
                      key={inst.id}
                      className="flex flex-col gap-2 rounded-lg border p-3 text-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <Link
                            to={`/instances/${inst.id}`}
                            className="truncate font-medium hover:underline"
                          >
                            {inst.name}
                          </Link>
                          <span className="truncate font-mono text-xs text-muted-foreground">
                            {maskUrlHost(inst.base_url)}
                          </span>
                        </div>
                        <div className="shrink-0">
                          {renderInstanceStatusBadge(inst)}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                        <span>汇报间隔：{inst.interval_minutes} 分钟</span>
                        {inst.last_error_message && (
                          <span className="truncate text-destructive">
                            {inst.last_error_message}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>名称</TableHead>
                        <TableHead>地址</TableHead>
                        <TableHead>间隔</TableHead>
                        <TableHead>状态</TableHead>
                        <TableHead>最近错误</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {instances.map((inst) => (
                        <TableRow key={inst.id}>
                          <TableCell className="font-medium">
                            <Link
                              to={`/instances/${inst.id}`}
                              className="hover:underline"
                            >
                              {inst.name}
                            </Link>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {maskUrlHost(inst.base_url)}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {inst.interval_minutes} 分钟
                          </TableCell>
                          <TableCell>{renderInstanceStatusBadge(inst)}</TableCell>
                          <TableCell>
                            {inst.last_error_message ? (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <span className="inline-block max-w-44 cursor-help truncate text-xs text-destructive" />
                                  }
                                >
                                  {inst.last_error_message}
                                </TooltipTrigger>
                                <TooltipContent className="max-w-xs break-words">
                                  {inst.last_error_message}
                                </TooltipContent>
                              </Tooltip>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                -
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>近期执行</CardTitle>
            <CardDescription>最近 10 条汇报任务执行明细</CardDescription>
            <CardAction>
              <Button
                render={<Link to="/runs" />}
                nativeButton={false}
                variant="ghost"
                size="sm"
              >
                查看全部
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex flex-col gap-3">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : recentRuns.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <ActivityIcon />
                  </EmptyMedia>
                  <EmptyTitle>暂无近期执行</EmptyTitle>
                  <EmptyDescription>
                    执行手动汇报或等待定时调度后将显示执行记录。
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="flex flex-col gap-2">
                {recentRuns.map((run) => {
                  const instName =
                    instanceNameMap.get(run.qb_instance_id) ??
                    `实例 #${run.qb_instance_id}`
                  return (
                    <Link
                      key={run.id}
                      to="/runs"
                      className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors hover:bg-muted/50"
                    >
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            #{run.id}
                          </span>
                          <span className="truncate font-medium">
                            {instName}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className="tabular-nums">
                            {run.torrent_count} 个种子
                          </span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {formatBeijingTime(run.started_at)}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {renderRunTriggerBadge(run.trigger_source)}
                        {renderRunStatusBadge(run.status)}
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  )
}
