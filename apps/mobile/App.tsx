import { ActivityIndicator, StatusBar, StyleSheet, View } from "react-native";

import { AuthProvider, useAuth } from "./src/lib/auth/AuthProvider";
import { AppActionsProvider } from "./src/navigation/app-actions";
import { Navigator } from "./src/navigation/Navigator";
import { SCREEN_REGISTRY } from "./src/navigation/registry";
import { LoginScreen } from "./src/screens/LoginScreen";
import { TeacherWrongSurfaceScreen } from "./src/screens/TeacherWrongSurfaceScreen";
import { colors } from "./src/theme/tokens";

function AuthGate() {
  const { phase, role, notice, refresh, logout, clearNotice } = useAuth();

  if (phase === "restoring") {
    return (
      <View style={styles.restoring}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (phase === "signed-out") {
    return <LoginScreen notice={notice} onClearNotice={clearNotice} onSignedIn={refresh} />;
  }

  if (role === "teacher" || role === "admin") {
    return <TeacherWrongSurfaceScreen onLogout={logout} />;
  }

  return (
    <AppActionsProvider logout={logout}>
      <Navigator registry={SCREEN_REGISTRY} />
    </AppActionsProvider>
  );
}

export default function App() {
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
