import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { AppProvider } from "@/contexts/AppContext";
import { ToastProvider } from "@/contexts/ToastContext";
import { PwaProvider } from "@/contexts/PwaContext";
import { AppLayout } from "@/layout/AppLayout";
import { ServiceWorkerManager } from "@/components/ServiceWorkerManager";
import { BrandMark } from "@/components/ui/BrandMark";
import { Spinner } from "@/components/ui/Spinner";
import { LoginPage } from "@/pages/LoginPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { MembersPage } from "@/pages/MembersPage";
import { ContributionsPage } from "@/pages/ContributionsPage";
import { ExpensesPage } from "@/pages/ExpensesPage";
import { MorePage } from "@/pages/MorePage";
import { ReportsPage } from "@/pages/ReportsPage";
import { AdminsPage } from "@/pages/AdminsPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { SetupRequiredPage } from "@/pages/SetupRequiredPage";
import { BrowserRouter } from "react-router-dom";

function ScrollToTop() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [location.pathname]);
  return null;
}

function SplashScreen() {
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas px-4">
      <div className="flex flex-col items-center gap-4">
        <BrandMark size="lg" subtitle />
        <div className="flex items-center gap-2 text-[12px] font-bold text-muted">
          <Spinner size={17} />
          جارٍ فتح الصندوق…
        </div>
      </div>
    </div>
  );
}

function AuthGate() {
  const { configured, loading, profile } = useAuth();

  if (!configured) return <SetupRequiredPage />;
  if (loading) return <SplashScreen />;
  if (!profile) return <LoginPage />;

  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route element={<AppLayout />}>
        <Route index element={<DashboardPage />} />
        <Route path="members" element={<MembersPage />} />
        <Route path="contributions" element={<ContributionsPage />} />
        <Route path="expenses" element={<ExpensesPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="more" element={<MorePage />} />
        <Route path="admins" element={<AdminsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <PwaProvider>
        <AuthProvider>
          <AppProvider>
            <BrowserRouter>
              <ServiceWorkerManager />
              <ScrollToTop />
              <AuthGate />
            </BrowserRouter>
          </AppProvider>
        </AuthProvider>
      </PwaProvider>
    </ToastProvider>
  );
}
