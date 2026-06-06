import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { Body, Button, Screen, Serif } from "../components/ui";
import { validationErrorMessage } from "../lib/auth/errors";
import { signInWithPassword } from "../lib/auth/session";
import { colors, radius, spacing } from "../theme/tokens";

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
    <Screen contentStyle={styles.content}>
      <Serif style={styles.brand}>Bujhchi</Serif>
      <Serif style={styles.title}>Welcome back.</Serif>
      <Body style={styles.subtitle}>Sign in to see assignments from your teachers.</Body>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Email</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          onChangeText={setEmail}
          placeholder="you@example.com"
          placeholderTextColor={colors.ink4}
          style={styles.input}
          value={email}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Password</Text>
        <TextInput
          autoComplete="password"
          onChangeText={setPassword}
          placeholder="••••••••"
          placeholderTextColor={colors.ink4}
          secureTextEntry
          style={styles.input}
          value={password}
        />
      </View>

      <Button title="Sign in" full loading={pending} onPress={() => void onSubmit()} style={styles.cta} />

      <Body style={styles.footnote}>
        New here or forgot your password? Create an account or reset it on the Bujhchi web app.
      </Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.xxl, paddingTop: 56, gap: spacing.lg },
  brand: { fontSize: 18, fontWeight: "600" },
  title: { fontSize: 32, fontWeight: "600", lineHeight: 38 },
  subtitle: { fontSize: 15, lineHeight: 22, marginBottom: spacing.xs },
  error: {
    backgroundColor: colors.claySoft,
    borderColor: colors.clay,
    borderRadius: radius.row,
    borderWidth: 1,
    color: colors.ink,
    padding: spacing.md,
    fontSize: 13,
  },
  notice: {
    backgroundColor: colors.strawSoft,
    borderColor: colors.straw,
    borderRadius: radius.row,
    borderWidth: 1,
    color: colors.ink,
    padding: spacing.md,
    fontSize: 13,
  },
  fieldGroup: { gap: 6 },
  label: {
    color: colors.ink3,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderRadius: radius.row,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 15,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
  },
  cta: { marginTop: spacing.sm },
  footnote: { color: colors.ink3, fontSize: 13, lineHeight: 20, marginTop: spacing.xs },
});
