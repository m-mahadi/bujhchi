// Minimal JS-only tab + stack navigator. Each tab keeps its own navigation
// stack; switching tabs preserves stack position (native-app convention from
// `ui/shared-mobile.jsx` MTabBar). No native dependencies.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { BackHandler, Pressable, StyleSheet, Text, View } from "react-native";

import { colors, radius, spacing } from "../theme/tokens";
import {
  ROUTE_TAB,
  TAB_LABELS,
  TAB_ORDER,
  TAB_ROOT,
  type RouteEntry,
  type RouteName,
  type RouteParams,
  type TabKey,
} from "./types";

export interface ScreenProps {
  params: RouteParams;
}

type ScreenComponent = ComponentType<ScreenProps>;

interface NavContextValue {
  navigate: (name: RouteName, params?: RouteParams) => void;
  replace: (name: RouteName, params?: RouteParams) => void;
  goBack: () => void;
  switchTab: (tab: TabKey) => void;
  canGoBack: boolean;
  activeTab: TabKey;
}

const NavContext = createContext<NavContextValue | null>(null);

export function useNav(): NavContextValue {
  const ctx = useContext(NavContext);
  if (!ctx) {
    throw new Error("useNav must be used within <Navigator>");
  }
  return ctx;
}

let keySeq = 0;
const makeEntry = (name: RouteName, params: RouteParams = {}): RouteEntry => {
  keySeq += 1;
  return { key: `${name}-${keySeq}`, name, params };
};

export function Navigator({ registry }: { registry: Record<RouteName, ScreenComponent> }) {
  const [activeTab, setActiveTab] = useState<TabKey>("home");
  const [stacks, setStacks] = useState<Record<TabKey, RouteEntry[]>>(() => ({
    home: [makeEntry(TAB_ROOT.home)],
    practice: [makeEntry(TAB_ROOT.practice)],
    library: [makeEntry(TAB_ROOT.library)],
    profile: [makeEntry(TAB_ROOT.profile)],
  }));
  // Avoid stale-closure double pushes when callbacks fire in quick succession.
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const stacksRef = useRef(stacks);
  stacksRef.current = stacks;

  const navigate = useCallback((name: RouteName, params: RouteParams = {}) => {
    const targetTab = ROUTE_TAB[name];
    setStacks((prev) => ({ ...prev, [targetTab]: [...prev[targetTab], makeEntry(name, params)] }));
    if (targetTab !== activeTabRef.current) {
      setActiveTab(targetTab);
    }
  }, []);

  const replace = useCallback((name: RouteName, params: RouteParams = {}) => {
    const targetTab = ROUTE_TAB[name];
    setStacks((prev) => {
      const next = prev[targetTab].slice(0, -1);
      next.push(makeEntry(name, params));
      return { ...prev, [targetTab]: next };
    });
    if (targetTab !== activeTabRef.current) {
      setActiveTab(targetTab);
    }
  }, []);

  const goBack = useCallback(() => {
    setStacks((prev) => {
      const tab = activeTabRef.current;
      if (prev[tab].length <= 1) {
        return prev;
      }
      return { ...prev, [tab]: prev[tab].slice(0, -1) };
    });
  }, []);

  const switchTab = useCallback((tab: TabKey) => {
    setActiveTab((current) => {
      if (current === tab) {
        // Re-tapping the active tab pops to its root.
        setStacks((prev) =>
          prev[tab].length > 1 ? { ...prev, [tab]: [prev[tab][0]!] } : prev,
        );
      }
      return tab;
    });
  }, []);

  // Android hardware back: pop the current tab's stack, then fall back to the
  // home tab, and only let Android exit the app from the home root.
  useEffect(() => {
    const onBack = (): boolean => {
      const tab = activeTabRef.current;
      if (stacksRef.current[tab].length > 1) {
        goBack();
        return true;
      }
      if (tab !== "home") {
        setActiveTab("home");
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener("hardwareBackPress", onBack);
    return () => sub.remove();
  }, [goBack]);

  const stack = stacks[activeTab];
  const current = stack[stack.length - 1]!;
  const Screen = registry[current.name];

  const value = useMemo<NavContextValue>(
    () => ({ navigate, replace, goBack, switchTab, canGoBack: stack.length > 1, activeTab }),
    [navigate, replace, goBack, switchTab, stack.length, activeTab],
  );

  return (
    <NavContext.Provider value={value}>
      <View style={styles.root}>
        <View style={styles.screen}>
          <Screen key={current.key} params={current.params} />
        </View>
        <TabBar activeTab={activeTab} onSelect={switchTab} />
      </View>
    </NavContext.Provider>
  );
}

function TabBar({ activeTab, onSelect }: { activeTab: TabKey; onSelect: (tab: TabKey) => void }) {
  return (
    <View style={styles.tabBar}>
      {TAB_ORDER.map((tab) => {
        const on = tab === activeTab;
        const { label, icon } = TAB_LABELS[tab];
        return (
          <Pressable
            key={tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onSelect(tab)}
            style={styles.tab}
          >
            <View style={[styles.tabIcon, on ? styles.tabIconOn : styles.tabIconOff]}>
              <Text style={[styles.tabGlyph, { color: on ? colors.bg : colors.ink3 }]}>{icon}</Text>
            </View>
            <Text style={[styles.tabLabel, { color: on ? colors.ink : colors.ink3 }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  screen: { flex: 1 },
  tabBar: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
  },
  tab: { flex: 1, alignItems: "center", gap: spacing.xs },
  tabIcon: {
    width: 26,
    height: 26,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  tabIconOn: { backgroundColor: colors.accent },
  tabIconOff: { borderWidth: 1.5, borderColor: colors.hairlineStrong },
  tabGlyph: { fontSize: 13, fontWeight: "600" },
  tabLabel: { fontSize: 10 },
});
