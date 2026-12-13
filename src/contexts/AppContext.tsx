import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { currentMonth, monthName } from "@/lib/format";
import { getSettings } from "@/services/api";
import { useAuth } from "./AuthContext";
import type { FundSettings } from "@/types";

interface AppContextValue {
  settings: FundSettings | null;
  settingsLoading: boolean;
  settingsError: string | null;
  refreshSettings: () => Promise<void>;
  year: number;
  selectedMonth: number;
  setSelectedMonth: (month: number) => void;
  monthLabelText: string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [settings, setSettings] = useState<FundSettings | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonthState] = useState<number>(currentMonth());

  const year = settings?.active_financial_year ?? new Date().getFullYear();

  const refreshSettings = useCallback(async () => {
    if (!profile) return;
    setSettingsLoading(true);
    try {
      const next = await getSettings();
      setSettings(next);
      setSettingsError(null);
    } catch (error) {
      console.error("settings load failed", error);
      setSettingsError("تعذر تحميل إعدادات الصندوق. اسحبي للأسفل أو أعيدي المحاولة.");
    } finally {
      setSettingsLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    if (!profile) {
      setSettings(null);
      setSettingsLoading(false);
      return;
    }
    void refreshSettings();
  }, [profile, refreshSettings]);

  const setSelectedMonth = useCallback((month: number) => {
    if (month >= 1 && month <= 12) setSelectedMonthState(month);
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      settings,
      settingsLoading,
      settingsError,
      refreshSettings,
      year,
      selectedMonth,
      setSelectedMonth,
      monthLabelText: monthName(selectedMonth),
    }),
    [settings, settingsLoading, settingsError, refreshSettings, year, selectedMonth, setSelectedMonth],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used within AppProvider");
  return context;
}
