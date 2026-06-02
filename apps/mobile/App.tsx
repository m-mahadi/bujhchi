import { useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";

import type { CapturedAnswer } from "./src/lib/capture/types";
import { AuthProvider, useAuth } from "./src/lib/auth/AuthProvider";
import { AnswerCaptureScreen } from "./src/screens/AnswerCaptureScreen";
import { LoginScreen } from "./src/screens/LoginScreen";
import { QuestionViewScreen } from "./src/screens/QuestionViewScreen";
import { ScannerDevScreen } from "./src/screens/ScannerDevScreen";
import { StudentDashboardScreen } from "./src/screens/StudentDashboardScreen";
import { TeacherWrongSurfaceScreen } from "./src/screens/TeacherWrongSurfaceScreen";

function AuthGate() {
  const { phase, role, notice, refresh, logout, clearNotice } = useAuth();
  const [showScannerDev, setShowScannerDev] = useState(false);
  const [openDeliveryId, setOpenDeliveryId] = useState<string | null>(null);
  const [captureQuestion, setCaptureQuestion] = useState<string | null>(null);

  if (phase === "restoring") {
    return (
      <View style={styles.restoring}>
        <ActivityIndicator size="large" color="#202124" />
      </View>
    );
  }

  if (phase === "signed-out") {
    return (
      <LoginScreen notice={notice} onClearNotice={clearNotice} onSignedIn={refresh} />
    );
  }

  if (showScannerDev && __DEV__) {
    return <ScannerDevScreen onClose={() => setShowScannerDev(false)} />;
  }

  if (role === "teacher" || role === "admin") {
    return <TeacherWrongSurfaceScreen onLogout={logout} />;
  }

  if (openDeliveryId && captureQuestion) {
    return (
      <AnswerCaptureScreen
        questionNumber={captureQuestion}
        onCancel={() => setCaptureQuestion(null)}
        onConfirm={(answer: CapturedAnswer) => {
          setCaptureQuestion(null);
          const count = answer.pages.length;
          Alert.alert(
            "Pages ready",
            `${count} page${count > 1 ? "s" : ""} captured for Q${answer.question_number}. ` +
              "Saving your answer to the server comes in the next step.",
          );
        }}
      />
    );
  }

  if (openDeliveryId) {
    return (
      <QuestionViewScreen
        deliveryId={openDeliveryId}
        onBack={() => setOpenDeliveryId(null)}
        onCapture={setCaptureQuestion}
      />
    );
  }

  return (
    <StudentDashboardScreen
      onOpenDelivery={setOpenDeliveryId}
      onLogout={logout}
      onOpenScannerDev={__DEV__ ? () => setShowScannerDev(true) : undefined}
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  restoring: {
    alignItems: "center",
    backgroundColor: "#f7f7f2",
    flex: 1,
    justifyContent: "center",
  },
});
