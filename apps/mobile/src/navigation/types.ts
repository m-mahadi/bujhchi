// Route + tab vocabulary for the JS-only navigator. Kept dependency-free so the
// APK rebuild stays a pure JS change (no react-navigation native modules).

export type TabKey = "home" | "practice" | "library" | "profile";

export const TAB_ORDER: TabKey[] = ["home", "practice", "library", "profile"];

export const TAB_LABELS: Record<TabKey, { label: string; icon: string }> = {
  home: { label: "Home", icon: "⌂" },
  practice: { label: "Practice", icon: "✎" },
  library: { label: "Library", icon: "▤" },
  profile: { label: "Profile", icon: "◍" },
};

/** All screen names addressable by the navigator, grouped by their home tab. */
export type RouteName =
  // home tab
  | "Home"
  | "AssignmentDetail"
  | "Take"
  | "Feedback"
  | "FeedbackQuestion"
  // practice tab
  | "Practice"
  | "Paywall"
  | "PaperSetup"
  | "SelfPracticeSession"
  | "SelfPracticeResult"
  // Self-practice answer capture — same screen as "Take" but kept in the
  // practice tab so goBack returns to the session, not the Home dashboard.
  | "PracticeTake"
  // library tab
  | "Library"
  // profile tab
  | "Profile"
  | "Notifications"
  | "JoinBatch"
  | "ChangePassword"
  | "History";

export type RouteParams = Record<string, unknown>;

export interface RouteEntry {
  key: string;
  name: RouteName;
  params: RouteParams;
}

/** Which tab a given route belongs to (so cross-tab navigation lands correctly). */
export const ROUTE_TAB: Record<RouteName, TabKey> = {
  Home: "home",
  AssignmentDetail: "home",
  Take: "home",
  Feedback: "home",
  FeedbackQuestion: "home",
  Practice: "practice",
  Paywall: "practice",
  PaperSetup: "practice",
  SelfPracticeSession: "practice",
  SelfPracticeResult: "practice",
  PracticeTake: "practice",
  Library: "library",
  Profile: "profile",
  Notifications: "profile",
  JoinBatch: "profile",
  ChangePassword: "profile",
  History: "profile",
};

export const TAB_ROOT: Record<TabKey, RouteName> = {
  home: "Home",
  practice: "Practice",
  library: "Library",
  profile: "Profile",
};
