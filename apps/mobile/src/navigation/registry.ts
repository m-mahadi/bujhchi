import type { ComponentType } from "react";

import { AssignmentDetailScreen } from "../screens/AssignmentDetailScreen";
import { ChangePasswordScreen } from "../screens/ChangePasswordScreen";
import { FeedbackQuestionScreen, FeedbackScreen } from "../screens/FeedbackScreens";
import { HistoryScreen } from "../screens/HistoryScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { JoinBatchScreen } from "../screens/JoinBatchScreen";
import { LibraryScreen } from "../screens/LibraryScreen";
import { NotificationsScreen } from "../screens/NotificationsScreen";
import { PaperSetupScreen } from "../screens/PaperSetupScreen";
import { PaywallScreen } from "../screens/PaywallScreen";
import { PracticeScreen } from "../screens/PracticeScreen";
import { ProfileScreen } from "../screens/ProfileScreen";
import { SelfPracticeResultScreen } from "../screens/SelfPracticeResultScreen";
import { SelfPracticeSessionScreen } from "../screens/SelfPracticeSessionScreen";
import { TakeScreen } from "../screens/AnswerCaptureScreen";
import type { ScreenProps } from "./Navigator";
import type { RouteName } from "./types";

export const SCREEN_REGISTRY: Record<RouteName, ComponentType<ScreenProps>> = {
  Home: HomeScreen,
  AssignmentDetail: AssignmentDetailScreen,
  Take: TakeScreen,
  Feedback: FeedbackScreen,
  FeedbackQuestion: FeedbackQuestionScreen,
  Practice: PracticeScreen,
  Paywall: PaywallScreen,
  PaperSetup: PaperSetupScreen,
  SelfPracticeSession: SelfPracticeSessionScreen,
  SelfPracticeResult: SelfPracticeResultScreen,
  PracticeTake: TakeScreen,
  Library: LibraryScreen,
  Profile: ProfileScreen,
  Notifications: NotificationsScreen,
  JoinBatch: JoinBatchScreen,
  ChangePassword: ChangePasswordScreen,
  History: HistoryScreen,
};
