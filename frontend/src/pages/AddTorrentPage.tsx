import * as React from "react"
import { Link, useParams } from "react-router-dom"
import { AlertCircleIcon, ArrowLeftIcon, SendIcon } from "lucide-react"

import { addTorrent, fetchInstance, type QBInstance } from "@/lib/api"
import { AppShell } from "@/components/layout/AppShell"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"

export default function AddTorrentPage() {
  const { id } = useParams<{ id: string }>()
  const instanceId = Number(id)
  const isValidId = Number.isInteger(instanceId) && instanceId > 0

  const [instance, setInstance] = React.useState<QBInstance | null>(null)
  const [loading, setLoading] = React.useState(isValidId)
  const [loadError, setLoadError] = React.useState<string | null>(
    isValidId ? null : "无效的实例 ID"
  )

  const [urls, setUrls] = React.useState("")
  const [savepath, setSavepath] = React.useState("")
  const [downloadLimit, setDownloadLimit] = React.useState("80.0")
  const [uploadLimit, setUploadLimit] = React.useState("80.0")
  const [submitError, setSubmitError] = React.useState<string | null>(null)
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => {
    if (!isValidId) return
    let cancelled = false
    async function init() {
      try {
        const data = await fetchInstance(instanceId)
        if (cancelled) return
        setInstance(data)
        setLoadError(null)
      } catch (err) {
        if (cancelled) return
        setLoadError(err instanceof Error ? err.message : "加载实例信息失败")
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting || !isValidId || !instance) return

    const trimmedUrls = urls.trim()
    if (!trimmedUrls) {
      setSubmitError("请输入至少一条磁力链接或种子 URL")
      return
    }

    const dlLimit = Number(downloadLimit)
    const ulLimit = Number(uploadLimit)
    if (!Number.isFinite(dlLimit) || dlLimit < 0 || !Number.isFinite(ulLimit) || ulLimit < 0) {
      setSubmitError("下载与上传限速必须为大于或等于 0 的数字")
      return
    }

    setSubmitError(null)
    setSubmitting(true)
    try {
      await addTorrent(instanceId, {
        urls: trimmedUrls,
        savepath: savepath.trim(),
        download_limit_speed: dlLimit,
        upload_limit_speed: ulLimit,
      })
      setUrls("")
      toast.add({
        title: "种子已派发",
        description: `已向「${instance.name}」提交下载任务`,
        type: "success",
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : "派发种子失败"
      setSubmitError(msg)
      toast.add({
        title: "派发种子失败",
        description: msg,
        type: "error",
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AppShell
      title="派发种子"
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
      <div className="flex max-w-2xl flex-col gap-4">
        {loadError && (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>加载实例信息失败</AlertTitle>
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        )}

        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>派发种子</CardTitle>
            {loading ? (
              <Skeleton className="h-4 w-56" />
            ) : instance ? (
              <CardDescription className="font-mono text-xs">
                目标实例：{instance.name} ({instance.base_url})
              </CardDescription>
            ) : (
              <CardDescription>目标实例不可用</CardDescription>
            )}
          </CardHeader>

          <form onSubmit={(e) => void handleSubmit(e)}>
            <CardContent className="flex flex-col gap-5">
              {submitError && (
                <Alert variant="destructive">
                  <AlertCircleIcon />
                  <AlertTitle>派发失败</AlertTitle>
                  <AlertDescription>{submitError}</AlertDescription>
                </Alert>
              )}

              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="torrent-urls">磁力链接或种子 URL</FieldLabel>
                  <Textarea
                    id="torrent-urls"
                    rows={5}
                    value={urls}
                    onChange={(e) => setUrls(e.target.value)}
                    placeholder={
                      "magnet:?xt=urn:btih:...\nhttps://example.com/example.torrent"
                    }
                    disabled={loading || Boolean(loadError)}
                    required
                  />
                  <FieldDescription>
                    支持多行输入，每行一条磁力链接或 HTTP/HTTPS 种子下载地址
                  </FieldDescription>
                </Field>

                <Field>
                  <FieldLabel htmlFor="torrent-savepath">保存路径（可选）</FieldLabel>
                  <Input
                    id="torrent-savepath"
                    value={savepath}
                    onChange={(e) => setSavepath(e.target.value)}
                    placeholder="留空则使用 qBittorrent 默认保存目录"
                    disabled={loading || Boolean(loadError)}
                  />
                </Field>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="torrent-dl-limit">
                      下载限速 (MiB/s)
                    </FieldLabel>
                    <Input
                      id="torrent-dl-limit"
                      type="number"
                      step="0.1"
                      min={0}
                      value={downloadLimit}
                      onChange={(e) => setDownloadLimit(e.target.value)}
                      disabled={loading || Boolean(loadError)}
                      required
                    />
                    <FieldDescription>0 表示不限速，默认 80.0 MiB/s</FieldDescription>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="torrent-ul-limit">
                      上传限速 (MiB/s)
                    </FieldLabel>
                    <Input
                      id="torrent-ul-limit"
                      type="number"
                      step="0.1"
                      min={0}
                      value={uploadLimit}
                      onChange={(e) => setUploadLimit(e.target.value)}
                      disabled={loading || Boolean(loadError)}
                      required
                    />
                    <FieldDescription>0 表示不限速，默认 80.0 MiB/s</FieldDescription>
                  </Field>
                </div>
              </FieldGroup>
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
              <Button
                type="submit"
                disabled={submitting || loading || Boolean(loadError)}
              >
                {submitting ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <SendIcon data-icon="inline-start" />
                )}
                派发种子
              </Button>
            </CardFooter>
          </form>
        </Card>
      </div>
    </AppShell>
  )
}
