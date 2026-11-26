import * as React from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import {
  AlertCircleIcon,
  EyeIcon,
  EyeOffIcon,
  LaptopIcon,
  LogInIcon,
  MoonIcon,
  SunIcon,
} from "lucide-react"

import { BrandLogo } from "@/components/BrandLogo"

import { fetchAuthConfig, login } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { useTheme, type Theme } from "@/lib/theme"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

const THEME_LABELS: Record<Theme, string> = {
  light: "浅色",
  dark: "深色",
  system: "系统",
}

function ThemeTriggerIcon({ theme }: { theme: Theme }) {
  if (theme === "light") return <SunIcon data-icon="inline-start" />
  if (theme === "dark") return <MoonIcon data-icon="inline-start" />
  return <LaptopIcon data-icon="inline-start" />
}

export default function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { appName, setAuth } = useAuth()
  const { theme, setTheme } = useTheme()

  const [fetchedAppName, setFetchedAppName] = React.useState<string | null>(
    null
  )
  const [username, setUsername] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [showPassword, setShowPassword] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [submitError, setSubmitError] = React.useState<string | null>(null)

  const resolvedAppName = fetchedAppName ?? appName

  React.useEffect(() => {
    let active = true
    fetchAuthConfig()
      .then((cfg) => {
        if (active && cfg.app_name) {
          setFetchedAppName(cfg.app_name)
        }
      })
      .catch(() => {
        // Keep appName from AuthContext / bootstrap fallback
      })
    return () => {
      active = false
    }
  }, [])

  const queryError = React.useMemo(() => {
    const raw = searchParams.get("error")
    const trimmed = raw?.trim() ?? ""
    return trimmed.length > 0 ? trimmed : null
  }, [searchParams])

  const displayError = submitError ?? queryError

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return

    const trimmedUsername = username.trim()
    if (!trimmedUsername || !password) {
      setSubmitError("请输入用户名和密码")
      return
    }

    setSubmitting(true)
    setSubmitError(null)
    try {
      const res = await login(trimmedUsername, password)
      setAuth({
        user: res.username,
        appName: resolvedAppName,
        authenticated: true,
      })
      toast.add({
        title: "登录成功",
        description: `欢迎回来，${res.username}`,
        type: "success",
      })
      navigate("/", { replace: true })
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "用户名或密码错误")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center bg-muted/30 p-4 pt-[max(3.5rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))]">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm" aria-label="切换界面主题" />
            }
          >
            <ThemeTriggerIcon theme={theme} />
            <span>主题：{THEME_LABELS[theme]}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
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
      </div>

      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <BrandLogo size="lg" />
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold tracking-tight">
              {resolvedAppName}
            </h1>
            <p className="text-sm text-muted-foreground">
              qBittorrent 多实例调度控制台
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>管理员登录</CardTitle>
            <CardDescription>
              使用管理员凭据登录以管理节点与自动化汇报任务
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {displayError && (
              <Alert variant="destructive">
                <AlertCircleIcon />
                <AlertTitle>登录失败</AlertTitle>
                <AlertDescription>{displayError}</AlertDescription>
              </Alert>
            )}

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="flex flex-col gap-5"
            >
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="login-username">用户名</FieldLabel>
                  <Input
                    id="login-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    placeholder="请输入管理员用户名"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="login-password">密码</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="login-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="请输入密码"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={submitting}
                      required
                    />
                    <InputGroupAddon align="inline-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => setShowPassword((prev) => !prev)}
                        disabled={submitting}
                        aria-label={showPassword ? "隐藏密码" : "显示密码"}
                      >
                        {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                      </Button>
                    </InputGroupAddon>
                  </InputGroup>
                </Field>
              </FieldGroup>

              <Button
                type="submit"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    登录中...
                  </>
                ) : (
                  <>
                    <LogInIcon data-icon="inline-start" />
                    登录
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
