import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { validationErrorMessage } from "../lib/auth/errors";
import { signInWithPassword } from "../lib/auth/session";

type LoginScreenProps = {
  notice?: string | null;
  onSignedIn: () => Promise<void>;
  onClearNotice?: () => void;
};

export function LoginScreen({ notice, onSignedIn, onClearNotice }: LoginScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit() {
    if (!email.trim() || !password) {
      setError(validationErrorMessage());
      return;
    }

    setPending(true);
    setError(null);
    onClearNotice?.();

    const result = await signInWithPassword(email, password);
    if (result.error) {
      setError(result.error);
      setPending(false);
      return;
    }

    await onSignedIn();
    setPending(false);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.content}>
        <Text style={styles.brand}>Bujhchi</Text>
        <Text style={styles.title}>Welcome back.</Text>
        <Text style={styles.subtitle}>Sign in to see assignments from your teachers.</Text>

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            onChangeText={setEmail}
            style={styles.input}
            value={email}
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Password</Text>
          <TextInput
            autoComplete="password"
            onChangeText={setPassword}
            secureTextEntry
            style={styles.input}
            value={password}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={pending}
          onPress={() => void onSubmit()}
          style={({ pressed }) => [styles.button, (pressed || pending) && styles.buttonPressed]}
        >
          {pending ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.buttonText}>Sign in</Text>
          )}
        </Pressable>

        <Text style={styles.footnote}>
          New here or forgot your password? Create an account or reset it on the Bujhchi web app.
        </Text>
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
    fontSize: 32,
    fontWeight: "500",
    lineHeight: 36,
  },
  subtitle: {
    color: "#5f6368",
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 8,
  },
  error: {
    backgroundColor: "#fde8e7",
    borderColor: "#d93025",
    borderRadius: 8,
    borderWidth: 1,
    color: "#8c1d18",
    padding: 12,
  },
  notice: {
    backgroundColor: "#fff8e6",
    borderColor: "#f0c14b",
    borderRadius: 8,
    borderWidth: 1,
    color: "#6b4f1d",
    padding: 12,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    color: "#5f6368",
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  input: {
    backgroundColor: "#ffffff",
    borderColor: "#d9dce1",
    borderRadius: 12,
    borderWidth: 1,
    fontSize: 15,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  button: {
    alignItems: "center",
    backgroundColor: "#202124",
    borderRadius: 12,
    justifyContent: "center",
    marginTop: 8,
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
  footnote: {
    color: "#5f6368",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
  },
});
