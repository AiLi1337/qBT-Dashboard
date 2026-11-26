import * as React from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  EyeIcon,
  EyeOffIcon,
  SaveIcon,
  Trash2Icon,
} from "lucide-react"

import {
  deleteInstance,
  fetchInstance,
  updateInstance,
  type QBInstance,
  type QBInstanceUpdatePayload,
} from "@/lib/api"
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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

interface EditFormState {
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

function toEditFormState(instance: QBInstance): EditFormState {
  return {
    name: instance.name,
    base_url: instance.base_url,
    username: instance.username,
    password: "",
    interval_minutes: String(instance.interval_minutes),
    request_timeout_seconds: String(instance.request_timeout_seconds),
    retry_count: String(instance.retry_count),
    verify_tls: instance.verify_tls,
    enabled: instance.enabled,
    reannounce_enabled: instance.reannounce_enabled,
  }
}

export default function InstanceEditPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const instanceId = Number(id)
  const isValidId = Number.isInteger(instanceId) && instanceId > 0

  const [instance, setInstance] = React.useState<QBInstance | null>(null)
  const [form, setForm] = React.useState<EditFormState | null>(null)
  const [loading, setLoading] = React.useState(isValidId)
  const [loadError, setLoadError] = React.useState<string | null>(
    isValidId ? null : "无效的实例 ID"
  )

  const [showPassword, setShowPassword] = React.useState(false)
  const [saveError, setSaveError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)

  const reloadData = React.useCallback(async () => {
    if (!isValidId) return
    setLoading(true)
    setLoadError(null)
    try {
      const data = await fetchInstance(instanceId)
      setInstance(data)
      setForm(toEditFormState(data))
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "加载实例配置失败")
    } finally {
      setLoading(false)
    }
  }, [instanceId, isValidId])

  React.useEffect(() => {
    if (!isValidId) return
    let cancelled = false
    async function init() {
      try {
        const data = await fetchInstance(instanceId)
        if (cancelled) return
        setInstance(data)
        setForm(toEditFormState(data))
        setLoadError(null)
      } catch (err) {
        if (cancelled) return
        setLoadError(err instanceof Error ? err.message : "加载实例配置失败")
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
  }, [instanceId, isValidId])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form || saving || !isValidId) return

    const name = form.name.trim()
    const baseUrl = form.base_url.trim()
    const username = form.username.trim()

    if (!name || !baseUrl || !username) {
      setSaveError("节点名称、服务地址和用户名不能为空")
      return
    }

    const intervalMinutes = Number(form.interval_minutes)
    const timeoutSeconds = Number(form.request_timeout_seconds)
    const retryCount = Number(form.retry_count)

    if (
      !Number.isInteger(intervalMinutes) ||
      intervalMinutes < 1 ||
      !Number.isInteger(timeoutSeconds) ||
      timeoutSeconds < 1 ||
      !Number.isInteger(retryCount) ||
      retryCount < 0
    ) {
      setSaveError("汇报间隔与超时时间必须为正整数，重试次数不能小于 0")
      return
    }

    const payload: QBInstanceUpdatePayload = {
      name,
      base_url: baseUrl,
      username,
      interval_minutes: intervalMinutes,
      request_timeout_seconds: timeoutSeconds,
      retry_count: retryCount,
      verify_tls: form.verify_tls,
      enabled: form.enabled,
      reannounce_enabled: form.reannounce_enabled,
    }
    if (form.password.length > 0) {
      payload.password = form.password
    }

    setSaveError(null)
    setSaving(true)
    try {
      const updated = await updateInstance(instanceId, payload)
      setInstance(updated)
      setForm(toEditFormState(updated))
      setShowPassword(false)
      toast.add({
        title: "实例配置已保存",
        description: `已更新「${updated.name}」`,
        type: "success",
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : "保存配置失败"
      setSaveError(msg)
      toast.add({
        title: "保存配置失败",
        description: msg,
        type: "error",
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!instance || deleting) return
    setDeleting(true)
    try {
      await deleteInstance(instance.id)
      toast.add({
        title: "实例已删除",
        description: `已移除实例「${instance.name}」`,
        type: "success",
      })
      setDeleteDialogOpen(false)
      navigate("/instances", { replace: true })
    } catch (err) {
      const msg = err instanceof Error ? err.message : "删除实例失败"
      toast.add({
        title: "删除实例失败",
        description: msg,
        type: "error",
      })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <AppShell
      title="编辑配置"
      breadcrumbs={[
        { label: "仪表盘", href: "/" },
        { label: "实例节点", href: "/instances" },
      ]}
      headerActions={
        isValidId ? (
          <Button
            variant="outline"
            size="sm"
            render={<Link to={`/instances/${instanceId}`} />}
            nativeButton={false}
          >
            <ArrowLeftIcon data-icon="inline-start" />
            查看种子
          </Button>
        ) : undefined
      }
    >
      {loading ? (
        <Card className="max-w-2xl">
          <CardHeader>
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-64" />
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
            <Skeleton className="h-24 w-full" />
          </CardContent>
          <CardFooter className="justify-end gap-2">
            <Skeleton className="h-8 w-24" />
          </CardFooter>
        </Card>
      ) : loadError || !instance || !form ? (
        <div className="flex max-w-2xl flex-col gap-4">
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>无法加载实例配置</AlertTitle>
            <AlertDescription>{loadError || "未找到对应实例"}</AlertDescription>
          </Alert>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              render={<Link to="/instances" />}
              nativeButton={false}
            >
              <ArrowLeftIcon data-icon="inline-start" />
              返回实例列表
            </Button>
            {isValidId && (
              <Button size="sm" onClick={() => void reloadData()}>
                重试
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex max-w-2xl flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>编辑实例配置</CardTitle>
              <CardDescription className="font-mono text-xs">
                {instance.name} · {instance.base_url}
              </CardDescription>
            </CardHeader>

            <form onSubmit={(e) => void handleSave(e)}>
              <CardContent className="flex flex-col gap-6">
                {saveError && (
                  <Alert variant="destructive">
                    <AlertCircleIcon />
                    <AlertTitle>保存失败</AlertTitle>
                    <AlertDescription>{saveError}</AlertDescription>
                  </Alert>
                )}

                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="edit-name">节点名称</FieldLabel>
                    <Input
                      id="edit-name"
                      value={form.name}
                      onChange={(e) =>
                        setForm((prev) =>
                          prev ? { ...prev, name: e.target.value } : prev
                        )
                      }
                      required
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="edit-base-url">服务地址</FieldLabel>
                    <Input
                      id="edit-base-url"
                      value={form.base_url}
                      onChange={(e) =>
                        setForm((prev) =>
                          prev ? { ...prev, base_url: e.target.value } : prev
                        )
                      }
                      required
                    />
                  </Field>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="edit-username">用户名</FieldLabel>
                      <Input
                        id="edit-username"
                        value={form.username}
                        onChange={(e) =>
                          setForm((prev) =>
                            prev ? { ...prev, username: e.target.value } : prev
                          )
                        }
                        autoComplete="username"
                        required
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="edit-password">密码</FieldLabel>
                      <InputGroup>
                        <InputGroupInput
                          id="edit-password"
                          type={showPassword ? "text" : "password"}
                          value={form.password}
                          onChange={(e) =>
                            setForm((prev) =>
                              prev ? { ...prev, password: e.target.value } : prev
                            )
                          }
                          placeholder="留空保持不变"
                          autoComplete="new-password"
                        />
                        <InputGroupAddon align="inline-end">
                          <InputGroupButton
                            size="icon-xs"
                            aria-label={showPassword ? "隐藏密码" : "显示密码"}
                            onClick={() => setShowPassword((v) => !v)}
                          >
                            {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                          </InputGroupButton>
                        </InputGroupAddon>
                      </InputGroup>
                      <FieldDescription>留空则保留原登录密码</FieldDescription>
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Field>
                      <FieldLabel htmlFor="edit-interval">汇报间隔 (分钟)</FieldLabel>
                      <Input
                        id="edit-interval"
                        type="number"
                        min={1}
                        value={form.interval_minutes}
                        onChange={(e) =>
                          setForm((prev) =>
                            prev
                              ? { ...prev, interval_minutes: e.target.value }
                              : prev
                          )
                        }
                        required
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="edit-timeout">请求超时 (秒)</FieldLabel>
                      <Input
                        id="edit-timeout"
                        type="number"
                        min={1}
                        value={form.request_timeout_seconds}
                        onChange={(e) =>
                          setForm((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  request_timeout_seconds: e.target.value,
                                }
                              : prev
                          )
                        }
                        required
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="edit-retry">失败重试次数</FieldLabel>
                      <Input
                        id="edit-retry"
                        type="number"
                        min={0}
                        value={form.retry_count}
                        onChange={(e) =>
                          setForm((prev) =>
                            prev ? { ...prev, retry_count: e.target.value } : prev
                          )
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
                        <FieldLabel htmlFor="edit-verify-tls">校验 TLS 证书</FieldLabel>
                        <FieldDescription>
                          内网自签名 HTTPS 请保持关闭，公网有效证书可开启
                        </FieldDescription>
                      </FieldContent>
                      <Switch
                        id="edit-verify-tls"
                        checked={form.verify_tls}
                        onCheckedChange={(checked) =>
                          setForm((prev) =>
                            prev ? { ...prev, verify_tls: checked } : prev
                          )
                        }
                      />
                    </Field>

                    <Field orientation="horizontal">
                      <FieldContent>
                        <FieldLabel htmlFor="edit-enabled">启用该节点</FieldLabel>
                        <FieldDescription>
                          停用后将暂停后台调度并标记为停用状态
                        </FieldDescription>
                      </FieldContent>
                      <Switch
                        id="edit-enabled"
                        checked={form.enabled}
                        onCheckedChange={(checked) =>
                          setForm((prev) =>
                            prev ? { ...prev, enabled: checked } : prev
                          )
                        }
                      />
                    </Field>

                    <Field orientation="horizontal">
                      <FieldContent>
                        <FieldLabel htmlFor="edit-reannounce">开启自动汇报</FieldLabel>
                        <FieldDescription>
                          按设定间隔自动向 Tracker 发送重新汇报请求
                        </FieldDescription>
                      </FieldContent>
                      <Switch
                        id="edit-reannounce"
                        checked={form.reannounce_enabled}
                        onCheckedChange={(checked) =>
                          setForm((prev) =>
                            prev
                              ? { ...prev, reannounce_enabled: checked }
                              : prev
                          )
                        }
                      />
                    </Field>
                  </FieldGroup>
                </FieldSet>
              </CardContent>

              <CardFooter className="mt-6 justify-between gap-2">
                <Button
                  variant="outline"
                  type="button"
                  render={<Link to="/instances" />}
                  nativeButton={false}
                >
                  返回列表
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <SaveIcon data-icon="inline-start" />
                  )}
                  保存配置
                </Button>
              </CardFooter>
            </form>
          </Card>

          <Card className="border-destructive/40">
            <CardHeader>
              <CardTitle className="text-destructive">Danger Zone</CardTitle>
              <CardDescription>
                删除实例后将同时清理调度任务与关联执行日志，该操作不可恢复。
              </CardDescription>
            </CardHeader>
            <CardFooter className="justify-end">
              <AlertDialog
                open={deleteDialogOpen}
                onOpenChange={(open) => {
                  if (!deleting) setDeleteDialogOpen(open)
                }}
              >
                <AlertDialogTrigger
                  render={<Button variant="destructive" disabled={deleting} />}
                >
                  <Trash2Icon data-icon="inline-start" />
                  删除实例
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      确认删除实例「{instance.name}」？
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      即将永久删除节点配置（{instance.base_url}
                      ）及其定时汇报任务与执行记录，此操作无法撤销。
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={deleting}>取消</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      disabled={deleting}
                      onClick={() => void handleDelete()}
                    >
                      {deleting && <Spinner data-icon="inline-start" />}
                      确认删除
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </CardFooter>
          </Card>
        </div>
      )}
    </AppShell>
  )
}
