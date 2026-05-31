import { Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";

import { teacherWrongSurfaceMessage } from "../lib/auth/errors";

type TeacherWrongSurfaceScreenProps = {
  onLogout: () => Promise<void>;
};

export function TeacherWrongSurfaceScreen({ onLogout }: TeacherWrongSurfaceScreenProps) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.content}>
        <Text style={styles.brand}>Bujhchi</Text>
        <Text style={styles.title}>Teacher account</Text>
        <Text style={styles.subtitle}>{teacherWrongSurfaceMessage()}</Text>

        <Pressable
          accessibilityRole="button"
          onPress={() => void onLogout()}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        >
          <Text style={styles.buttonText}>Sign out</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f7f7f2",
  },
  content: {
    flex: 1,
    gap: 16,
    paddingHorizontal: 24,
    paddingTop: 48,
  },
  brand: {
    color: "#202124",
    fontSize: 18,
    fontWeight: "600",
  },
  title: {
    color: "#202124",
    fontSize: 28,
    fontWeight: "500",
  },
  subtitle: {
    color: "#5f6368",
    fontSize: 15,
    lineHeight: 22,
  },
  button: {
    alignItems: "center",
    backgroundColor: "#202124",
    borderRadius: 12,
    justifyContent: "center",
    marginTop: 24,
    minHeight: 48,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },
});
