import { useEffect, useState } from "react";
import { ActivityIndicator, StatusBar, StyleSheet, View } from "react-native";

import { AdminNavigator } from "./src/admin/AdminNavigator";
import { AuthProvider, useAuth } from "./src/lib/auth/AuthProvider";
import { configurePushNotifications } from "./src/lib/push/notifications";
import { AppActionsProvider } from "./src/navigation/app-actions";
import { Navigator } from "./src/navigation/Navigator";
import { SCREEN_REGISTRY } from "./src/navigation/registry";
import { LoginScreen } from "./src/screens/LoginScreen";
import { SignupScreen } from "./src/screens/SignupScreen";
import { TeacherNavigator } from "./src/teacher/TeacherNavigator";
import { colors } from "./src/theme/tokens";

function AuthGate() {
  const { phase, role, notice, refresh, logout, clearNotice } = useAuth();
  const [authView, setAuthView] = useState<"login" | "signup">("login");

  if (phase === "restoring") {
    return (
      <View style={styles.restoring}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (phase === "signed-out") {
    if (authView === "signup") {
      return <SignupScreen onSignedIn={refresh} onBackToLogin={() => setAuthView("login")} />;
    }
    return (
      <LoginScreen
        notice={notice}
        onClearNotice={clearNotice}
        onSignedIn={refresh}
        onCreateAccount={() => setAuthView("signup")}
      />
    );
  }

  if (role === "teacher") {
    return (
      <AppActionsProvider logout={logout}>
        <TeacherNavigator />
      </AppActionsProvider>
    );
  }

  if (role === "admin") {
    return (
      <AppActionsProvider logout={logout}>
        <AdminNavigator />
      </AppActionsProvider>
    );
  }

  return (
    <AppActionsProvider logout={logout}>
      <Navigator registry={SCREEN_REGISTRY} />
    </AppActionsProvider>
  );
}

export default function App() {
  useEffect(() => {
    void configurePushNotifications();
  }, []);

  return (
    <AuthProvider>
      <StatusBar barStyle="light-content" backgroundColor={colors.bg} />
      <AuthGate />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  restoring: {
    alignItems: "center",
    backgroundColor: colors.bg,
    flex: 1,
    justifyContent: "center",
  },
});
