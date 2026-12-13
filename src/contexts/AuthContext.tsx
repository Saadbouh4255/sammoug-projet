import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { hasSupabaseConfig } from "@/lib/env";
import { SESSION_EXPIRED_EVENT } from "@/lib/errors";
import { signInWithPin, signOut as signOutService, registerAdmin } from "@/services/auth";
import type { Profile } from "@/types";

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  notice: string | null;
  setNotice: (value: string | null) => void;
  login: (phone: string, pin: string) => Promise<Profile>;
  register: (input: {
    full_name: string;
    phone: string;
    pin: string;
    pin_confirm: string;
  }) => Promise<string>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function statusNotice(status: Profile["status"]): string {
  switch (status) {
    case "pending":
      return "حسابك قيد المراجعة بانتظار موافقة إدارة الصندوق.";
    case "disabled":
      return "تم إيقاف حسابك. يرجى التواصل مع إدارة الصندوق.";
    case "rejected":
      return "لم تتم الموافقة على طلب حسابك. يرجى التواصل مع إدارة الصندوق.";
    default:
      return "";
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const mounted = useRef(true);
  const adopting = useRef<string | null>(null);

  const clearLocal = useCallback(() => {
    setSession(null);
    setProfile(null);
    setLoading(false);
  }, []);

  const adopt = useCallback(
    async (nextSession: Session | null) => {
      if (!supabase) {
        setLoading(false);
        return;
      }
      if (!nextSession) {
        clearLocal();
        return;
      }

      if (adopting.current === nextSession.access_token) return;
      adopting.current = nextSession.access_token;
      setSession(nextSession);

      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, full_name, phone, role, status")
          .eq("id", nextSession.user.id)
          .maybeSingle();

        if (error) throw error;
        if (!mounted.current) return;

        const nextProfile = (data as Profile | null) ?? null;
        if (!nextProfile) {
          await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
          setNotice("لم يتم العثور على ملف الحساب. يرجى التواصل مع إدارة الصندوق.");
          clearLocal();
          return;
        }

        if (nextProfile.status !== "approved") {
          await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
          setNotice(statusNotice(nextProfile.status));
          clearLocal();
          return;
        }

        setProfile(nextProfile);
        setLoading(false);
      } catch (error) {
        if (!mounted.current) return;
        console.error("profile load failed", error);
        setNotice("تعذر تحميل بيانات الحساب. تحققي من الاتصال وحاولي مرة أخرى.");
        clearLocal();
      } finally {
        if (adopting.current === nextSession.access_token) {
          adopting.current = null;
        }
      }
    },
    [clearLocal],
  );

  useEffect(() => {
    mounted.current = true;

    if (!supabase) {
      setLoading(false);
      return () => {
        mounted.current = false;
      };
    }

    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted.current) return;
      if (data.session) void adopt(data.session);
      else setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted.current) return;
      if (event === "SIGNED_OUT") {
        clearLocal();
        return;
      }
      if (nextSession && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED")) {
        void adopt(nextSession);
      }
    });

    const onExpired = () => {
      setNotice("انتهت الجلسة. يرجى تسجيل الدخول من جديد.");
      void signOutService().finally(clearLocal);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);

    return () => {
      mounted.current = false;
      listener.subscription.unsubscribe();
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    };
  }, [adopt, clearLocal]);

  const login = useCallback(
    async (phone: string, pin: string) => {
      setNotice(null);
      const nextProfile = await signInWithPin(phone, pin);
      if (nextProfile.status !== "approved") {
        await signOutService();
        throw new Error(statusNotice(nextProfile.status));
      }
      setProfile(nextProfile);
      setLoading(false);
      const { data } = await supabase!.auth.getSession();
      setSession(data.session ?? null);
      return nextProfile;
    },
    [],
  );

  const register = useCallback(
    async (input: { full_name: string; phone: string; pin: string; pin_confirm: string }) =>
      registerAdmin(input),
    [],
  );

  const logout = useCallback(async () => {
    await signOutService();
    setNotice(null);
    clearLocal();
  }, [clearLocal]);

  const refreshProfile = useCallback(async () => {
    if (!supabase) return;
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      clearLocal();
      return;
    }
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, phone, role, status")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (error) return;
    const nextProfile = (data as Profile | null) ?? null;
    if (!nextProfile || nextProfile.status !== "approved") {
      setNotice(nextProfile ? statusNotice(nextProfile.status) : "تم إيقاف حسابك.");
      await signOutService();
      clearLocal();
      return;
    }
    setProfile(nextProfile);
  }, [clearLocal]);

  const value = useMemo<AuthContextValue>(
    () => ({
      configured: hasSupabaseConfig,
      loading,
      session,
      profile,
      notice,
      setNotice,
      login,
      register,
      logout,
      refreshProfile,
    }),
    [loading, session, profile, notice, login, register, logout, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
