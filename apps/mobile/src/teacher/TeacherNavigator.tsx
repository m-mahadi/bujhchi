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
import { BackHandler, StyleSheet, View } from "react-native";

import { MobileTabBar } from "../components/ui";
import { teacherPushTarget, usePushNotificationTarget } from "../lib/push/notifications";
import { colors } from "../theme/tokens";
import { TeacherAssignmentsScreen } from "./screens/TeacherAssignmentsScreen";
import { TeacherBatchDetailScreen } from "./screens/TeacherBatchDetailScreen";
import { TeacherCreateAssignmentScreen } from "./screens/TeacherCreateAssignmentScreen";
import { TeacherBatchesScreen } from "./screens/TeacherBatchesScreen";
import { TeacherBillingScreen } from "./screens/TeacherBillingScreen";
import { TeacherHomeScreen } from "./screens/TeacherHomeScreen";
import { TeacherProfileScreen } from "./screens/TeacherProfileScreen";
import { TeacherResultsScreen } from "./screens/TeacherResultsScreen";

export type TeacherTabKey = "home" | "batches" | "work" | "billing" | "profile";

export type TeacherRouteName =
  | "TeacherHome"
  | "TeacherBatches"
  | "TeacherBatchDetail"
  | "TeacherAssignments"
  | "TeacherCreateAssignment"
  | "TeacherResults"
  | "TeacherBilling"
  | "TeacherProfile";

export type TeacherRouteParams = Record<string, unknown>;

type TeacherRouteEntry = {
  key: string;
  name: TeacherRouteName;
  params: TeacherRouteParams;
};

type TeacherScreenProps = {
  params: TeacherRouteParams;
};

type TeacherNavContextValue = {
  navigate: (name: TeacherRouteName, params?: TeacherRouteParams) => void;
  goBack: () => void;
  switchTab: (tab: TeacherTabKey) => void;
  canGoBack: boolean;
  activeTab: TeacherTabKey;
};

const TAB_ORDER: TeacherTabKey[] = ["home", "batches", "work", "billing", "profile"];

const TAB_LABELS: Record<TeacherTabKey, { label: string; icon: string }> = {
  home: { label: "Home", icon: "H" },
  batches: { label: "Batches", icon: "B" },
  work: { label: "Work", icon: "W" },
  billing: { label: "Billing", icon: "$" },
  profile: { label: "Profile", icon: "P" },
};

const TAB_ROOT: Record<TeacherTabKey, TeacherRouteName> = {
  home: "TeacherHome",
  batches: "TeacherBatches",
  work: "TeacherAssignments",
  billing: "TeacherBilling",
  profile: "TeacherProfile",
};

const ROUTE_TAB: Record<TeacherRouteName, TeacherTabKey> = {
  TeacherHome: "home",
  TeacherBatches: "batches",
  TeacherBatchDetail: "batches",
  TeacherAssignments: "work",
  TeacherCreateAssignment: "work",
  TeacherResults: "work",
  TeacherBilling: "billing",
  TeacherProfile: "profile",
};

const REGISTRY: Record<TeacherRouteName, ComponentType<TeacherScreenProps>> = {
  TeacherHome: TeacherHomeScreen,
  TeacherBatches: TeacherBatchesScreen,
  TeacherBatchDetail: TeacherBatchDetailScreen,
  TeacherAssignments: TeacherAssignmentsScreen,
  TeacherCreateAssignment: TeacherCreateAssignmentScreen,
  TeacherResults: TeacherResultsScreen,
  TeacherBilling: TeacherBillingScreen,
  TeacherProfile: TeacherProfileScreen,
};

const TeacherNavContext = createContext<TeacherNavContextValue | null>(null);

export function useTeacherNav(): TeacherNavContextValue {
  const ctx = useContext(TeacherNavContext);
  if (!ctx) {
    throw new Error("useTeacherNav must be used within TeacherNavigator");
  }
  return ctx;
}

let keySeq = 0;
function makeEntry(
  name: TeacherRouteName,
  params: TeacherRouteParams = {},
): TeacherRouteEntry {
  keySeq += 1;
  return { key: `${name}-${keySeq}`, name, params };
}

export function TeacherNavigator() {
  const [activeTab, setActiveTab] = useState<TeacherTabKey>("home");
  const [stacks, setStacks] = useState<Record<TeacherTabKey, TeacherRouteEntry[]>>(() => ({
    home: [makeEntry(TAB_ROOT.home)],
    batches: [makeEntry(TAB_ROOT.batches)],
    work: [makeEntry(TAB_ROOT.work)],
    billing: [makeEntry(TAB_ROOT.billing)],
    profile: [makeEntry(TAB_ROOT.profile)],
  }));

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const stacksRef = useRef(stacks);
  stacksRef.current = stacks;

  const navigate = useCallback((name: TeacherRouteName, params: TeacherRouteParams = {}) => {
    const targetTab = ROUTE_TAB[name];
    setStacks((prev) => ({ ...prev, [targetTab]: [...prev[targetTab], makeEntry(name, params)] }));
    if (targetTab !== activeTabRef.current) {
      setActiveTab(targetTab);
    }
  }, []);

  usePushNotificationTarget(useCallback((target) => teacherPushTarget(target, navigate), [navigate]));

  const goBack = useCallback(() => {
    setStacks((prev) => {
      const tab = activeTabRef.current;
      if (prev[tab].length <= 1) {
        return prev;
      }
      return { ...prev, [tab]: prev[tab].slice(0, -1) };
    });
  }, []);

  const switchTab = useCallback((tab: TeacherTabKey) => {
    setActiveTab((current) => {
      if (current === tab) {
        setStacks((prev) =>
          prev[tab].length > 1 ? { ...prev, [tab]: [prev[tab][0]!] } : prev,
        );
      }
      return tab;
    });
  }, []);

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
  const Screen = REGISTRY[current.name];

  const value = useMemo<TeacherNavContextValue>(
    () => ({ navigate, goBack, switchTab, canGoBack: stack.length > 1, activeTab }),
    [navigate, goBack, switchTab, stack.length, activeTab],
  );

  return (
    <TeacherNavContext.Provider value={value}>
      <View style={styles.root}>
        <View style={styles.screen}>
          <Screen key={current.key} params={current.params} />
        </View>
        <TeacherTabBar activeTab={activeTab} onSelect={switchTab} />
      </View>
    </TeacherNavContext.Provider>
  );
}

function TeacherTabBar({
  activeTab,
  onSelect,
}: {
  activeTab: TeacherTabKey;
  onSelect: (tab: TeacherTabKey) => void;
}) {
  const tabs = TAB_ORDER.map((key) => ({ key, ...TAB_LABELS[key] }));
  return <MobileTabBar tabs={tabs} activeTab={activeTab} onSelect={onSelect} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  screen: { flex: 1 },
});
