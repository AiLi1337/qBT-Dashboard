import * as React from "react"
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom"

import { AuthContext, AuthProvider, useAuth } from "@/lib/auth"
import type { AuthContextValue, AuthStateUpdate } from "@/lib/auth"
import { Spinner } from "@/components/ui/spinner"
import AddTorrentPage from "@/pages/AddTorrentPage"
import DashboardPage from "@/pages/DashboardPage"
import InstanceDetailPage from "@/pages/InstanceDetailPage"
import InstanceEditPage from "@/pages/InstanceEditPage"
import InstancesPage from "@/pages/InstancesPage"
import LoginPage from "@/pages/LoginPage"
import RunsPage from "@/pages/RunsPage"

export { AuthContext, useAuth }
export type { AuthContextValue, AuthStateUpdate }

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { authenticated, loading } = useAuth()
  if (loading) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Spinner className="size-6" />
      </div>
    )
  }
  if (!authenticated) {
    return <Navigate to="/login" replace />
  }
  return <>{children}</>
}

function GuestOnly({ children }: { children: React.ReactNode }) {
  const { authenticated, loading } = useAuth()
  if (loading) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Spinner className="size-6" />
      </div>
    )
  }
  if (authenticated) {
    return <Navigate to="/" replace />
  }
  return <>{children}</>
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={
              <GuestOnly>
                <LoginPage />
              </GuestOnly>
            }
          />
          <Route
            path="/"
            element={
              <RequireAuth>
                <DashboardPage />
              </RequireAuth>
            }
          />
          <Route
            path="/instances"
            element={
              <RequireAuth>
                <InstancesPage />
              </RequireAuth>
            }
          />
          <Route
            path="/instances/:id"
            element={
              <RequireAuth>
                <InstanceDetailPage />
              </RequireAuth>
            }
          />
          <Route
            path="/instances/:id/edit"
            element={
              <RequireAuth>
                <InstanceEditPage />
              </RequireAuth>
            }
          />
          <Route
            path="/instances/:id/torrents/add"
            element={
              <RequireAuth>
                <AddTorrentPage />
              </RequireAuth>
            }
          />
          <Route
            path="/runs"
            element={
              <RequireAuth>
                <RunsPage />
              </RequireAuth>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
