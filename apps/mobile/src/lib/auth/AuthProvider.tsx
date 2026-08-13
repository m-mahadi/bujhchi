import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { missingRoleMessage } from "./errors";
import { resolveAppRole, type AppRole } from "./role";
import { restoreSession, signOut, subscribeToAuthChanges } from "./session";
import { registerPushTokenOnce, resetPushRegistration } from "../push/register";
import { getSupabaseClient } from "../supabase/client";

export type AuthPhase = "restoring" | "signed-out" | "signed-in";

type AuthContextValue = {
  phase: AuthPhase;
  role: AppRole | null;
  notice: string | null;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  clearNotice: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<AuthPhase>("restoring");
  const [role, setRole] = useState<AppRole | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const syncSession = async () => {
    const session = await restoreSession();
    if (!session) {
      setRole(null);
      setPhase("signed-out");
      return;
    }

    const resolved = await resolveAppRole(getSupabaseClient());
    if (!resolved) {
      await signOut();
      setRole(null);
      setNotice(missingRoleMessage());
      setPhase("signed-out");
      return;
    }

    setNotice(null);

    setRole(resolved.role);
    setPhase("signed-in");
    // Fire-and-forget: push registration must never delay or fail sign-in.
    void registerPushTokenOnce();
  };

  useEffect(() => {
    void syncSession();
    const unsubscribe = subscribeToAuthChanges(() => {
      void syncSession();
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();

    const handleAppState = (nextState: AppStateStatus) => {
      if (nextState === "active") {
        void supabase.auth.startAutoRefresh();
      } else {
        void supabase.auth.stopAutoRefresh();
      }
    };

    handleAppState(AppState.currentState);
    const subscription = AppState.addEventListener("change", handleAppState);
    return () => {
      subscription.remove();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      phase,
      role,
      notice,
      refresh: syncSession,
      clearNotice: () => setNotice(null),
      logout: async () => {
        await signOut();
        resetPushRegistration();
        setRole(null);
        setNotice(null);
        setPhase("signed-out");
      },
    }),
    [phase, role, notice],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
