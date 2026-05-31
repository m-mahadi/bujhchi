import { Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";

type HomeScreenProps = {
  onLogout: () => Promise<void>;
  onOpenScannerDev?: () => void;
};

export function HomeScreen({ onLogout, onOpenScannerDev }: HomeScreenProps) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.content}>
        <Text style={styles.brand}>Bujhchi</Text>
        <Text style={styles.title}>You are signed in.</Text>
        <Text style={styles.subtitle}>
          Assignments and submissions arrive in later blocks — this screen confirms your session
          persists on mobile.
        </Text>

        {__DEV__ && onOpenScannerDev ? (
          <Pressable
            accessibilityRole="button"
            onPress={onOpenScannerDev}
            style={({ pressed }) => [styles.devButton, pressed && styles.buttonPressed]}
          >
            <Text style={styles.devButtonText}>Open scanner (dev)</Text>
          </Pressable>
        ) : null}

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
  devButton: {
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderColor: "#9aa0a6",
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 44,
    marginTop: 8,
  },
  devButtonText: {
    color: "#202124",
    fontSize: 14,
    fontWeight: "600",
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
