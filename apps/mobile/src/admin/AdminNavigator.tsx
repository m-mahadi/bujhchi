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
import { colors } from "../theme/tokens";
import { AdminHomeScreen } from "./screens/AdminHomeScreen";
import { AdminProfileScreen } from "./screens/AdminProfileScreen";
import { AdminStudentsScreen } from "./screens/AdminStudentsScreen";
import { AdminTeachersScreen } from "./screens/AdminTeachersScreen";

export type AdminTabKey = "home" | "teachers" | "students" | "profile";

export type AdminRouteName =
  | "AdminHome"
  | "AdminTeachers"
  | "AdminStudents"
  | "AdminProfile";

export type AdminRouteParams = Record<string, unknown>;

type AdminRouteEntry = {
  key: string;
  name: AdminRouteName;
  params: AdminRouteParams;
};

type AdminScreenProps = {
  params: AdminRouteParams;
};

type AdminNavContextValue = {
  navigate: (name: AdminRouteName, params?: AdminRouteParams) => void;
  goBack: () => void;
  switchTab: (tab: AdminTabKey) => void;
  canGoBack: boolean;
  activeTab: AdminTabKey;
};

const TAB_ORDER: AdminTabKey[] = ["home", "teachers", "students", "profile"];

const TAB_LABELS: Record<AdminTabKey, { label: string; icon: string }> = {
  home: { label: "Home", icon: "H" },
  teachers: { label: "Teachers", icon: "T" },
  students: { label: "Students", icon: "S" },
  profile: { label: "Profile", icon: "P" },
};

const TAB_ROOT: Record<AdminTabKey, AdminRouteName> = {
  home: "AdminHome",
  teachers: "AdminTeachers",
  students: "AdminStudents",
  profile: "AdminProfile",
};

const ROUTE_TAB: Record<AdminRouteName, AdminTabKey> = {
  AdminHome: "home",
  AdminTeachers: "teachers",
  AdminStudents: "students",
  AdminProfile: "profile",
};

const REGISTRY: Record<AdminRouteName, ComponentType<AdminScreenProps>> = {
  AdminHome: AdminHomeScreen,
  AdminTeachers: AdminTeachersScreen,
  AdminStudents: AdminStudentsScreen,
  AdminProfile: AdminProfileScreen,
};

const AdminNavContext = createContext<AdminNavContextValue | null>(null);

export function useAdminNav(): AdminNavContextValue {
  const ctx = useContext(AdminNavContext);
  if (!ctx) {
    throw new Error("useAdminNav must be used within AdminNavigator");
  }
  return ctx;
}

let keySeq = 0;
function makeEntry(name: AdminRouteName, params: AdminRouteParams = {}): AdminRouteEntry {
  keySeq += 1;
  return { key: `${name}-${keySeq}`, name, params };
}

export function AdminNavigator() {
  const [activeTab, setActiveTab] = useState<AdminTabKey>("home");
  const [stacks, setStacks] = useState<Record<AdminTabKey, AdminRouteEntry[]>>(() => ({
    home: [makeEntry(TAB_ROOT.home)],
    teachers: [makeEntry(TAB_ROOT.teachers)],
    students: [makeEntry(TAB_ROOT.students)],
    profile: [makeEntry(TAB_ROOT.profile)],
  }));

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const stacksRef = useRef(stacks);
  stacksRef.current = stacks;

  const navigate = useCallback((name: AdminRouteName, params: AdminRouteParams = {}) => {
    const targetTab = ROUTE_TAB[name];
    setStacks((prev) => ({ ...prev, [targetTab]: [...prev[targetTab], makeEntry(name, params)] }));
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

  const switchTab = useCallback((tab: AdminTabKey) => {
    setActiveTab((current) => {
      if (current === tab) {
        setStacks((prev) =>
          prev[tab].length > 1 ? { ...prev, [tab]: [prev[tab][0]!]} : prev,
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

  const value = useMemo<AdminNavContextValue>(
    () => ({ navigate, goBack, switchTab, canGoBack: stack.length > 1, activeTab }),
    [navigate, goBack, switchTab, stack.length, activeTab],
  );

  return (
    <AdminNavContext.Provider value={value}>
      <View style={styles.root}>
        <View style={styles.screen}>
          <Screen key={current.key} params={current.params} />
        </View>
        <AdminTabBar activeTab={activeTab} onSelect={switchTab} />
      </View>
    </AdminNavContext.Provider>
  );
}

function AdminTabBar({
  activeTab,
  onSelect,
}: {
  activeTab: AdminTabKey;
  onSelect: (tab: AdminTabKey) => void;
}) {
  const tabs = TAB_ORDER.map((key) => ({ key, ...TAB_LABELS[key] }));
  return <MobileTabBar tabs={tabs} activeTab={activeTab} onSelect={onSelect} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  screen: { flex: 1 },
});
