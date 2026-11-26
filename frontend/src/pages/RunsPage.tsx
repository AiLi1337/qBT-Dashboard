import * as React from "react"
import { Link, useSearchParams } from "react-router-dom"
import { cn } from "cn"
import {
  AlertCircleIcon,
  FileSearchIcon,
  InboxIcon,
  RefreshCwIcon,
} from "lucide-react"

import { AppShell } from "@/components/layout/AppShell"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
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
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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
import {
  fetchInstances,
  fetchRuns,
  type PaginatedRuns,
  type QBInstance,
  type ReannounceRun,
} from "@/lib/api"
import { formatBeijingTime } from "@/lib/format"

const PAGE_SIZE_VALUES = [25, 50, 100, 200] as const

const PAGE_SIZE_ITEMS = PAGE_SIZE_VALUES.map((size) => ({
  label: `${size} 条/页`,
  value: String(size),
}))

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback
  const num = Number(raw)
  if (!Number.isInteger(num) || num < 1) return fallback
  return num
}

function parsePageSize(raw: string | null): number {
  const num = parsePositiveInt(raw, 50)
  return (PAGE_SIZE_VALUES as readonly number[]).includes(num) ? num : 50
}

function parseInstanceId(raw: string | null): number | null {
  if (!raw || raw === "all") return null
  const num = Number(raw)
  if (!Number.isInteger(num) || num < 1) return null
  return num
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message
  }
  return fallback
}

function buildPaginationItems(
  currentPage: number,
  totalPages: number
): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1)
  }

  const items: Array<number | "ellipsis"> = [1]
  const start = Math.max(2, currentPage - 1)
  const end = Math.min(totalPages - 1, currentPage + 1)

  if (start > 2) {
    items.push("ellipsis")
  }
  for (let p = start; p <= end; p += 1) {
    items.push(p)
  }
  if (end < totalPages - 1) {
    items.push("ellipsis")
  }
  items.push(totalPages)

  return items
}

function renderTriggerSourceBadge(source: string) {
  if (source === "manual") {
    return (
      <Badge
        variant="outline"
        className="border-status-info/30 bg-status-info/15 text-status-info"
      >
        手动触发
      </Badge>
    )
  }
  if (source === "scheduled") {
    return <Badge variant="secondary">定时任务</Badge>
  }
  return <Badge variant="outline">{source || "未知"}</Badge>
}

function renderRunStatusBadge(status: string) {
  if (status === "succeeded") {
    return (
      <Badge
        variant="outline"
        className="border-status-success/30 bg-status-success/15 text-status-success"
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
        className="border-status-info/30 bg-status-info/15 text-status-info"
      >
        运行中
      </Badge>
    )
  }
  return <Badge variant="secondary">{status || "未知"}</Badge>
}

export default function RunsPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const page = parsePositiveInt(searchParams.get("page"), 1)
  const pageSize = parsePageSize(searchParams.get("page_size"))
  const instanceId = parseInstanceId(searchParams.get("instance_id"))

  const [instances, setInstances] = React.useState<QBInstance[]>([])
  const [runsData, setRunsData] = React.useState<PaginatedRuns | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [refreshing, setRefreshing] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const [detailRun, setDetailRun] = React.useState<ReannounceRun | null>(null)

  const requestSeqRef = React.useRef(0)

  const loadInstancesList = React.useCallback(async () => {
    try {
      const list = await fetchInstances()
      setInstances(list)
    } catch {
      // Keep fallback instance ID labels if instance list fails
    }
  }, [])

  const fetchRunsPage = React.useCallback(async () => {
    const seq = ++requestSeqRef.current
    try {
      const res = await fetchRuns({
        page,
        page_size: pageSize,
        instance_id: instanceId,
      })
      if (seq !== requestSeqRef.current) return
      setRunsData(res)
      setError(null)
    } catch (err) {
      if (seq !== requestSeqRef.current) return
      setError(getErrorMessage(err, "加载执行日志失败"))
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [instanceId, page, pageSize])

  React.useEffect(() => {
    let active = true
    void fetchInstances()
      .then((list) => {
        if (active) setInstances(list)
      })
      .catch(() => {
        // Keep fallback instance ID labels if instance list fails
      })
    return () => {
      active = false
    }
  }, [])

  React.useEffect(() => {
    let active = true
    const seq = ++requestSeqRef.current
    void fetchRuns({
      page,
      page_size: pageSize,
      instance_id: instanceId,
    })
      .then((res) => {
        if (!active || seq !== requestSeqRef.current) return
        setRunsData(res)
        setError(null)
      })
      .catch((err) => {
        if (!active || seq !== requestSeqRef.current) return
        setError(getErrorMessage(err, "加载执行日志失败"))
      })
      .finally(() => {
        if (!active || seq !== requestSeqRef.current) return
        setLoading(false)
        setRefreshing(false)
      })
    return () => {
      active = false
    }
  }, [instanceId, page, pageSize])

  const instanceMap = React.useMemo(() => {
    const map = new Map<number, QBInstance>()
    for (const inst of instances) {
      map.set(inst.id, inst)
    }
    return map
  }, [instances])

  const instanceItems = React.useMemo(() => {
    const items = [
      { label: "全部实例", value: "all" },
      ...instances.map((inst) => ({
        label: inst.name,
        value: String(inst.id),
      })),
    ]
    if (
      instanceId !== null &&
      !items.some((item) => item.value === String(instanceId))
    ) {
      items.push({
        label: `实例 #${instanceId}`,
        value: String(instanceId),
      })
    }
    return items
  }, [instanceId, instances])

  const updateQuery = React.useCallback(
    (next: {
      page?: number
      page_size?: number
      instance_id?: number | null
    }) => {
      const targetPage = next.page ?? page
      const targetPageSize = next.page_size ?? pageSize
      const targetInstanceId =
        next.instance_id !== undefined ? next.instance_id : instanceId

      const params = new URLSearchParams()
      params.set("page", String(targetPage))
      params.set("page_size", String(targetPageSize))
      if (targetInstanceId !== null) {
        params.set("instance_id", String(targetInstanceId))
      }
      setSearchParams(params)
    },
    [instanceId, page, pageSize, setSearchParams]
  )

  const buildPageHref = React.useCallback(
    (targetPage: number) => {
      const params = new URLSearchParams()
      params.set("page", String(targetPage))
      params.set("page_size", String(pageSize))
      if (instanceId !== null) {
        params.set("instance_id", String(instanceId))
      }
      return `?${params.toString()}`
    },
    [instanceId, pageSize]
  )

  const handleRefresh = React.useCallback(async () => {
    if (refreshing || loading) return
    setRefreshing(true)
    setError(null)
    await Promise.all([loadInstancesList(), fetchRunsPage()])
    toast.add({
      title: "执行日志已刷新",
      type: "success",
    })
  }, [fetchRunsPage, loadInstancesList, loading, refreshing])

  const total = runsData?.total ?? 0
  const totalPages = runsData?.total_pages ?? 1
  const currentPage = runsData?.page ?? page
  const runs = runsData?.items ?? []

  const paginationItems = React.useMemo(
    () => buildPaginationItems(currentPage, totalPages),
    [currentPage, totalPages]
  )

  const headerActions = (
    <Button
      variant="outline"
      size="sm"
      onClick={() => void handleRefresh()}
      disabled={refreshing || loading}
    >
      {refreshing || loading ? (
        <Spinner data-icon="inline-start" />
      ) : (
        <RefreshCwIcon data-icon="inline-start" />
      )}
      刷新
    </Button>
  )

  return (
    <AppShell
      title="执行日志"
      breadcrumbs={[{ label: "仪表盘", href: "/" }, { label: "执行日志" }]}
      headerActions={headerActions}
    >
      <Card>
        <CardHeader className="border-b">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <Select
                items={instanceItems}
                value={instanceId === null ? "all" : String(instanceId)}
                onValueChange={(value) => {
                  const nextId =
                    !value || value === "all" ? null : parseInstanceId(value)
                  updateQuery({ page: 1, instance_id: nextId })
                }}
              >
                <SelectTrigger className="w-full sm:w-52" aria-label="筛选实例">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {instanceItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>

              <Select
                items={PAGE_SIZE_ITEMS}
                value={String(pageSize)}
                onValueChange={(value) => {
                  const nextSize = parsePageSize(value)
                  updateQuery({ page: 1, page_size: nextSize })
                }}
              >
                <SelectTrigger className="w-full sm:w-32" aria-label="每页条数">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {PAGE_SIZE_ITEMS.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4 pt-4">
          {error && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>加载执行日志失败</AlertTitle>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>{error}</span>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    setRefreshing(true)
                    setError(null)
                    void fetchRunsPage()
                  }}
                >
                  重试
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {loading ? (
            <div className="flex flex-col gap-3 py-2">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-4">
                  <Skeleton className="h-5 w-14" />
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-5 flex-1" />
                  <Skeleton className="h-5 w-16" />
                </div>
              ))}
            </div>
          ) : runs.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <InboxIcon />
                </EmptyMedia>
                <EmptyTitle>暂无执行日志</EmptyTitle>
                <EmptyDescription>
                  {instanceId !== null
                    ? "当前筛选实例下还没有汇报执行记录。"
                    : "当定时任务或手动触发汇报后，执行记录将在此展示。"}
                </EmptyDescription>
              </EmptyHeader>
              {instanceId !== null && (
                <EmptyContent>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => updateQuery({ page: 1, instance_id: null })}
                  >
                    查看全部实例
                  </Button>
                </EmptyContent>
              )}
            </Empty>
          ) : (
            <>
              <div className="flex flex-col gap-3 md:hidden">
                {runs.map((run) => {
                  const instName =
                    instanceMap.get(run.qb_instance_id)?.name ??
                    `实例 #${run.qb_instance_id}`
                  const hasError = Boolean(run.error_message?.trim())
                  return (
                    <div
                      key={run.id}
                      className="flex flex-col gap-2.5 rounded-lg border p-3 text-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            #{run.id}
                          </span>
                          <Link
                            to={`/instances/${run.qb_instance_id}`}
                            className="truncate font-medium text-primary hover:underline"
                          >
                            {instName}
                          </Link>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {renderTriggerSourceBadge(run.trigger_source)}
                          {renderRunStatusBadge(run.status)}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground tabular-nums">
                        <div className="flex flex-col gap-0.5">
                          <span>开始时间</span>
                          <span className="font-mono text-foreground">
                            {formatBeijingTime(run.started_at)}
                          </span>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <span>结束 / 种子数</span>
                          <span className="font-mono text-foreground">
                            {run.finished_at
                              ? formatBeijingTime(run.finished_at)
                              : "-"}{" "}
                            · {run.torrent_count}
                          </span>
                        </div>
                      </div>

                      {hasError && (
                        <div className="flex items-center justify-between gap-2 rounded-md bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                          <span className="truncate">{run.error_message}</span>
                          <Button
                            variant="ghost"
                            size="xs"
                            className="shrink-0"
                            onClick={() => setDetailRun(run)}
                          >
                            <FileSearchIcon data-icon="inline-start" />
                            详情
                          </Button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>ID</TableHead>
                      <TableHead>实例名称</TableHead>
                      <TableHead>触发来源</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>开始时间</TableHead>
                      <TableHead>结束时间</TableHead>
                      <TableHead className="text-right">种子数</TableHead>
                      <TableHead>错误详情</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {runs.map((run) => {
                      const instName =
                        instanceMap.get(run.qb_instance_id)?.name ??
                        `实例 #${run.qb_instance_id}`
                      const hasError = Boolean(run.error_message?.trim())

                      return (
                        <TableRow key={run.id}>
                          <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                            #{run.id}
                          </TableCell>

                          <TableCell>
                            <Link
                              to={`/instances/${run.qb_instance_id}`}
                              className="font-medium text-primary hover:underline"
                            >
                              {instName}
                            </Link>
                          </TableCell>

                          <TableCell>
                            {renderTriggerSourceBadge(run.trigger_source)}
                          </TableCell>

                          <TableCell>{renderRunStatusBadge(run.status)}</TableCell>

                          <TableCell className="font-mono text-xs tabular-nums">
                            {formatBeijingTime(run.started_at)}
                          </TableCell>

                          <TableCell className="font-mono text-xs tabular-nums">
                            {formatBeijingTime(run.finished_at)}
                          </TableCell>

                          <TableCell className="text-right font-mono tabular-nums">
                            {run.torrent_count}
                          </TableCell>

                          <TableCell className="max-w-xs">
                            {!hasError ? (
                              <span className="text-muted-foreground">-</span>
                            ) : (
                              <div className="flex items-center gap-2">
                                <Tooltip>
                                  <TooltipTrigger
                                    render={
                                      <span className="truncate text-xs text-destructive" />
                                    }
                                  >
                                    {run.error_message}
                                  </TooltipTrigger>
                                  <TooltipContent className="max-w-sm break-all">
                                    {run.error_message}
                                  </TooltipContent>
                                </Tooltip>

                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => setDetailRun(run)}
                                >
                                  <FileSearchIcon data-icon="inline-start" />
                                  查看
                                </Button>
                              </div>
                            )}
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

        <CardFooter className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <div className="text-sm text-muted-foreground tabular-nums">
            共 {total} 条记录 · 第 {currentPage} / {totalPages} 页
          </div>

          <Pagination className="mx-0 w-auto justify-end">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  text="上一页"
                  href={buildPageHref(Math.max(1, currentPage - 1))}
                  aria-disabled={currentPage <= 1}
                  className={cn(
                    currentPage <= 1 && "pointer-events-none opacity-50"
                  )}
                  onClick={(e) => {
                    e.preventDefault()
                    if (currentPage > 1) {
                      updateQuery({ page: currentPage - 1 })
                    }
                  }}
                />
              </PaginationItem>

              {paginationItems.map((item, idx) =>
                item === "ellipsis" ? (
                  <PaginationItem key={`ellipsis-${idx}`}>
                    <PaginationEllipsis />
                  </PaginationItem>
                ) : (
                  <PaginationItem key={item}>
                    <PaginationLink
                      href={buildPageHref(item)}
                      isActive={item === currentPage}
                      onClick={(e) => {
                        e.preventDefault()
                        if (item !== currentPage) {
                          updateQuery({ page: item })
                        }
                      }}
                    >
                      {item}
                    </PaginationLink>
                  </PaginationItem>
                )
              )}

              <PaginationItem>
                <PaginationNext
                  text="下一页"
                  href={buildPageHref(Math.min(totalPages, currentPage + 1))}
                  aria-disabled={currentPage >= totalPages}
                  className={cn(
                    currentPage >= totalPages &&
                      "pointer-events-none opacity-50"
                  )}
                  onClick={(e) => {
                    e.preventDefault()
                    if (currentPage < totalPages) {
                      updateQuery({ page: currentPage + 1 })
                    }
                  }}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        </CardFooter>
      </Card>

      {/* 错误详情 Dialog */}
      <Dialog
        open={detailRun !== null}
        onOpenChange={(open) => {
          if (!open) setDetailRun(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>执行错误详情 #{detailRun?.id}</DialogTitle>
            <DialogDescription>
              {detailRun
                ? `${instanceMap.get(detailRun.qb_instance_id)?.name ?? `实例 #${detailRun.qb_instance_id}`} · ${formatBeijingTime(detailRun.started_at)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <pre className="max-h-80 overflow-auto rounded-lg border bg-muted/50 p-3 font-mono text-xs whitespace-pre-wrap break-all text-destructive">
            {detailRun?.error_message}
          </pre>
        </DialogContent>
      </Dialog>
    </AppShell>
  )
}
