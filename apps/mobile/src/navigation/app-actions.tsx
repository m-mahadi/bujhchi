// App-level actions that screens need but that live above the navigator
// (e.g. sign-out, which clears auth state in App.tsx).

import { createContext, useContext, type ReactNode } from "react";

interface AppActions {
  logout: () => Promise<void>;
}

const AppActionsContext = createContext<AppActions | null>(null);

export function AppActionsProvider({ logout, children }: { logout: () => Promise<void>; children: ReactNode }) {
  return <AppActionsContext.Provider value={{ logout }}>{children}</AppActionsContext.Provider>;
}

export function useAppActions(): AppActions {
  const ctx = useContext(AppActionsContext);
  if (!ctx) {
    throw new Error("useAppActions must be used within AppActionsProvider");
  }
  return ctx;
}
