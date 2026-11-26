import * as React from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { cn } from "cn"
import {
  ActivityIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  LaptopIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MoonIcon,
  RefreshCwIcon,
  ServerIcon,
  SunIcon,
} from "lucide-react"

import { BrandLogo } from "@/components/BrandLogo"
import { useIsMobile } from "@/hooks/use-mobile"

import {
  fetchInstances,
  fetchTorrents,
  logout,
  type QBInstance,
  type TorrentItem,
} from "@/lib/api"
import { useAuth } from "@/lib/auth"
import {
  formatRatio,
  formatSeedPeer,
  formatSpeed,
  getTorrentStateMeta,
  type TorrentStateTone,
} from "@/lib/format"
import { useTheme, type Theme } from "@/lib/theme"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

export interface BreadcrumbEntry {
  label: string
  href?: string
}

export interface AppShellProps {
  title: string
  breadcrumbs?: BreadcrumbEntry[]
  headerActions?: React.ReactNode
  children: React.ReactNode
}

interface MonitorInstanceState {
  loading: boolean
  error: string | null
  torrents: TorrentItem[] | null
  count: number | null
}

const AUTO_REFRESH_MS = 10_000

const TONE_CLASS_MAP: Record<TorrentStateTone, string> = {
  info: "text-status-info",
  success: "text-status-success",
  warning: "text-status-warning",
  danger: "text-destructive",
  muted: "text-muted-foreground",
}

const THEME_LABELS: Record<Theme, string> = {
  light: "浅色",
  dark: "深色",
  system: "系统",
}

function ThemeIcon({ theme }: { theme: Theme }) {
  if (theme === "light") return <SunIcon />
  if (theme === "dark") return <MoonIcon />
  return <LaptopIcon />
}

export function AppShell({
  title,
  breadcrumbs,
  headerActions,
  children,
}: AppShellProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, appName, setAuth } = useAuth()
  const { theme, setTheme } = useTheme()
  const isMobile = useIsMobile()

  const [instances, setInstances] = React.useState<QBInstance[]>([])
  const [instancesLoading, setInstancesLoading] = React.useState(true)
  const [expandedIds, setExpandedIds] = React.useState<Record<number, boolean>>(
    {}
  )
  const [monitorMap, setMonitorMap] = React.useState<
    Record<number, MonitorInstanceState>
  >({})
  const [manualRefreshing, setManualRefreshing] = React.useState(false)
  const [loggingOut, setLoggingOut] = React.useState(false)

  const expandedIdsRef = React.useRef(expandedIds)
  React.useEffect(() => {
    expandedIdsRef.current = expandedIds
  }, [expandedIds])

  const loadInstanceList = React.useCallback(async () => {
    try {
      const list = await fetchInstances()
      setInstances(list)
      return list
    } catch {
      return null
    } finally {
      setInstancesLoading(false)
    }
  }, [])

  const loadTorrentsForInstance = React.useCallback(
    async (instanceId: number, showLoadingState = false) => {
      if (showLoadingState) {
        setMonitorMap((prev) => ({
          ...prev,
          [instanceId]: {
            loading: true,
            error: null,
            torrents: prev[instanceId]?.torrents ?? null,
            count: prev[instanceId]?.count ?? null,
          },
        }))
      }
      try {
        const torrents = await fetchTorrents(instanceId)
        setMonitorMap((prev) => ({
          ...prev,
          [instanceId]: {
            loading: false,
            error: null,
            torrents,
            count: torrents.length,
          },
        }))
        return { ok: true as const, count: torrents.length }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "加载种子列表失败"
        setMonitorMap((prev) => ({
          ...prev,
          [instanceId]: {
            loading: false,
            error: message,
            torrents: prev[instanceId]?.torrents ?? null,
            count: prev[instanceId]?.count ?? null,
          },
        }))
        return { ok: false as const, message }
      }
    },
    []
  )

  React.useEffect(() => {
    let active = true
    fetchInstances()
      .then((list) => {
        if (active) setInstances(list)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setInstancesLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      const activeIds = Object.entries(expandedIdsRef.current)
        .filter(([, open]) => open)
        .map(([id]) => Number(id))
      if (activeIds.length === 0) return
      void Promise.allSettled(
        activeIds.map((id) => loadTorrentsForInstance(id, false))
      )
    }, AUTO_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [loadTorrentsForInstance])

  const handleToggleInstance = React.useCallback(
    (instanceId: number, open: boolean) => {
      setExpandedIds((prev) => ({ ...prev, [instanceId]: open }))
      if (open) {
        const existing = monitorMap[instanceId]
        void loadTorrentsForInstance(instanceId, !existing?.torrents)
      }
    },
    [loadTorrentsForInstance, monitorMap]
  )

  const handleManualRefresh = React.useCallback(async () => {
    if (manualRefreshing) return
    setManualRefreshing(true)
    try {
      await loadInstanceList()
      const activeIds = Object.entries(expandedIdsRef.current)
        .filter(([, open]) => open)
        .map(([id]) => Number(id))
      if (activeIds.length === 0) {
        toast.add({
          title: "实例列表已刷新",
          description: "展开任意实例即可查看实时种子监控",
          type: "success",
        })
        return
      }
      const results = await Promise.all(
        activeIds.map((id) => loadTorrentsForInstance(id, false))
      )
      const failed = results.filter((r) => !r.ok)
      const totalCount = results.reduce(
        (sum, r) => sum + (r.ok ? r.count : 0),
        0
      )
      if (failed.length > 0) {
        toast.add({
          title: `部分实例刷新失败 (${failed.length}/${activeIds.length})`,
          description: failed[0].ok ? undefined : failed[0].message,
          type: "error",
        })
      } else {
        toast.add({
          title: `种子列表已刷新，共 ${totalCount} 个种子`,
          type: "success",
        })
      }
    } finally {
      setManualRefreshing(false)
    }
  }, [loadInstanceList, loadTorrentsForInstance, manualRefreshing])

  const handleLogout = React.useCallback(async () => {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      await logout()
    } catch {
      // Proceed to /login even if session already expired
    } finally {
      setAuth({ user: null, authenticated: false })
      setLoggingOut(false)
      navigate("/login", { replace: true })
    }
  }, [loggingOut, navigate, setAuth])

  const isDashboard = location.pathname === "/"
  const isInstances =
    location.pathname === "/instances" ||
    location.pathname.startsWith("/instances/")
  const isRuns = location.pathname === "/runs"

  const userInitial = (user || "A").slice(0, 1).toUpperCase()

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="lg"
                render={<Link to="/" />}
                tooltip={appName}
              >
                <BrandLogo size="sm" />
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">{appName}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    Fleet Manager
                  </span>
                </div>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>导航</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={isDashboard}
                    render={<Link to="/" />}
                    tooltip="仪表盘"
                  >
                    <LayoutDashboardIcon />
                    <span>仪表盘</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>

                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={isInstances}
                    render={<Link to="/instances" />}
                    tooltip="实例节点"
                  >
                    <ServerIcon />
                    <span>实例节点</span>
                  </SidebarMenuButton>
                  <SidebarMenuBadge>
                    {instancesLoading ? "…" : instances.length}
                  </SidebarMenuBadge>
                </SidebarMenuItem>

                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={isRuns}
                    render={<Link to="/runs" />}
                    tooltip="执行日志"
                  >
                    <ActivityIcon />
                    <span>执行日志</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarGroup className="group-data-[collapsible=icon]:hidden">
            <div className="flex items-center justify-between pr-1">
              <SidebarGroupLabel>种子实时监控</SidebarGroupLabel>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => void handleManualRefresh()}
                      disabled={manualRefreshing}
                      aria-label="刷新种子列表"
                    />
                  }
                >
                  {manualRefreshing ? (
                    <Spinner />
                  ) : (
                    <RefreshCwIcon />
                  )}
                </TooltipTrigger>
                <TooltipContent side="right">
                  刷新已展开实例的种子状态
                </TooltipContent>
              </Tooltip>
            </div>

            <SidebarGroupContent>
              {instancesLoading ? (
                <div className="flex flex-col gap-2 px-2 py-1">
                  <Skeleton className="h-7 w-full" />
                  <Skeleton className="h-7 w-full" />
                </div>
              ) : instances.length === 0 ? (
                <p className="px-2 py-2 text-xs text-muted-foreground">
                  暂无已配置的实例
                </p>
              ) : (
                <SidebarMenu>
                  {instances.map((inst) => {
                    const isOpen = Boolean(expandedIds[inst.id])
                    const state = monitorMap[inst.id]
                    const countLabel = state?.loading
                      ? null
                      : state?.count !== null && state?.count !== undefined
                        ? String(state.count)
                        : "--"

                    return (
                      <Collapsible
                        key={inst.id}
                        open={isOpen}
                        onOpenChange={(open) =>
                          handleToggleInstance(inst.id, open)
                        }
                      >
                        <SidebarMenuItem>
                          <CollapsibleTrigger
                            render={
                              <SidebarMenuButton
                                className="justify-between"
                                size="sm"
                              />
                            }
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <ChevronRightIcon
                                className={cn(
                                  "shrink-0 transition-transform duration-200",
                                  isOpen && "rotate-90"
                                )}
                              />
                              <span className="truncate">{inst.name}</span>
                            </span>
                            {state?.loading ? (
                              <Spinner className="size-3 shrink-0" />
                            ) : (
                              <Badge variant="secondary" className="shrink-0">
                                {countLabel}
                              </Badge>
                            )}
                          </CollapsibleTrigger>

                          <CollapsibleContent>
                            <div className="ml-2 border-l border-sidebar-border pl-2 pt-1">
                              {state?.loading && !state.torrents ? (
                                <div className="flex flex-col gap-2 py-1">
                                  <Skeleton className="h-8 w-full" />
                                  <Skeleton className="h-8 w-full" />
                                  <Skeleton className="h-8 w-full" />
                                </div>
                              ) : state?.error ? (
                                <p className="px-2 py-2 text-xs text-destructive">
                                  {state.error}
                                </p>
                              ) : !state?.torrents ||
                                state.torrents.length === 0 ? (
                                <p className="px-2 py-2 text-xs text-muted-foreground">
                                  暂无种子
                                </p>
                              ) : (
                                <ScrollArea className="max-h-56 pr-1">
                                  <div className="flex flex-col gap-1.5 py-1">
                                    {state.torrents.map((torrent) => {
                                      const meta = getTorrentStateMeta(
                                        torrent.state
                                      )
                                      return (
                                        <div
                                          key={torrent.hash}
                                          className="flex flex-col gap-0.5 rounded-md border border-sidebar-border/60 bg-background/50 px-2 py-1.5 text-xs"
                                        >
                                          <div className="flex items-center justify-between gap-1">
                                            <span
                                              className={cn(
                                                "truncate font-medium",
                                                TONE_CLASS_MAP[meta.tone]
                                              )}
                                              title={torrent.name}
                                            >
                                              {torrent.name}
                                            </span>
                                            <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-muted-foreground">
                                              {formatRatio(torrent.ratio)}
                                            </span>
                                          </div>
                                          <div className="flex items-center justify-between gap-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                                            <span>
                                              S{" "}
                                              {formatSeedPeer(
                                                torrent.num_seeds,
                                                torrent.num_complete
                                              )}{" "}
                                              · P{" "}
                                              {formatSeedPeer(
                                                torrent.num_leechs,
                                                torrent.num_incomplete
                                              )}
                                            </span>
                                          </div>
                                          <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                                            <span className="inline-flex items-center gap-0.5 text-status-info">
                                              <ArrowDownIcon className="size-3" />
                                              {formatSpeed(torrent.dlspeed)}
                                            </span>
                                            <span className="inline-flex items-center gap-0.5 text-status-success">
                                              <ArrowUpIcon className="size-3" />
                                              {formatSpeed(torrent.upspeed)}
                                            </span>
                                          </div>
                                        </div>
                                      )
                                    })}
                                  </div>
                                </ScrollArea>
                              )}
                            </div>
                          </CollapsibleContent>
                        </SidebarMenuItem>
                      </Collapsible>
                    )
                  })}
                </SidebarMenu>
              )}
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <SidebarMenuButton tooltip={`主题：${THEME_LABELS[theme]}`} />
                  }
                >
                  <ThemeIcon theme={theme} />
                  <span>主题：{THEME_LABELS[theme]}</span>
                  <ChevronsUpDownIcon className="ml-auto" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side={isMobile ? "top" : "right"}
                  align="end"
                >
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>界面主题</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={theme}
                      onValueChange={(value) => setTheme(value as Theme)}
                    >
                      <DropdownMenuRadioItem value="light">
                        <SunIcon />
                        浅色
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="dark">
                        <MoonIcon />
                        深色
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="system">
                        <LaptopIcon />
                        系统
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>

            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <SidebarMenuButton
                      size="lg"
                      tooltip={user || "管理员"}
                    />
                  }
                >
                  <Avatar size="sm">
                    <AvatarFallback>{userInitial}</AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">
                      {user || "管理员"}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      已登录
                    </span>
                  </div>
                  <ChevronsUpDownIcon className="ml-auto" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side={isMobile ? "top" : "right"}
                  align="end"
                >
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>
                      当前账号：{user || "管理员"}
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={loggingOut}
                      onClick={() => void handleLogout()}
                    >
                      {loggingOut ? <Spinner /> : <LogOutIcon />}
                      退出登录
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>

        <SidebarRail />
      </Sidebar>

      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-10 flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-background/95 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur supports-backdrop-filter:bg-background/60 sm:px-4 md:flex-nowrap md:gap-4 md:py-0">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-4" />
            <Breadcrumb className="min-w-0">
              <BreadcrumbList className="flex-nowrap overflow-hidden">
                {breadcrumbs &&
                  breadcrumbs.map((crumb, idx) => (
                    <React.Fragment key={`${crumb.label}-${idx}`}>
                      <BreadcrumbItem className="hidden sm:inline-flex">
                        {crumb.href ? (
                          <BreadcrumbLink render={<Link to={crumb.href} />}>
                            {crumb.label}
                          </BreadcrumbLink>
                        ) : (
                          <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                        )}
                      </BreadcrumbItem>
                      <BreadcrumbSeparator className="hidden sm:inline-flex" />
                    </React.Fragment>
                  ))}
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbPage className="truncate">{title}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>
          {headerActions && (
            <div className="flex max-w-full flex-wrap items-center gap-2">
              {headerActions}
            </div>
          )}
        </header>

        <div className="flex min-w-0 flex-1 flex-col gap-6 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:p-6">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
