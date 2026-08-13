import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Body, Button, Screen, Serif } from "../components/ui";
import { signInWithPassword } from "../lib/auth/session";
import { colors, radius, spacing } from "../theme/tokens";

type LoginScreenProps = {
  notice?: string | null;
  onSignedIn: () => Promise<void>;
  onClearNotice?: () => void;
  onCreateAccount?: () => void;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginScreen({ notice, onSignedIn, onClearNotice, onCreateAccount }: LoginScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState({ email: false, password: false });
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const passwordRef = useRef<TextInput>(null);
  const trimmedEmail = email.trim();
  const emailError =
    trimmedEmail.length === 0
      ? "Enter your email address."
      : !EMAIL_PATTERN.test(trimmedEmail)
        ? "Enter a valid email address."
        : null;
  // Login never enforces a minimum length: existing accounts may have shorter
  // passwords than today's signup rule, and the server is the authority anyway.
  const passwordError = password.length === 0 ? "Enter your password." : null;

  async function onSubmit() {
    if (pending) return;

    setSubmitted(true);
    if (emailError || passwordError) {
      setError(null);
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

    try {
      await onSignedIn();
    } finally {
      setPending(false);
    }
  }

  return (
    <Screen contentStyle={styles.content} keyboardAvoiding>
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
          onBlur={() => setTouched((value) => ({ ...value, email: true }))}
          onChangeText={(value) => {
            setEmail(value);
            setError(null);
          }}
          onSubmitEditing={() => passwordRef.current?.focus()}
          placeholder="you@example.com"
          placeholderTextColor={colors.ink4}
          returnKeyType="next"
          style={[styles.input, (submitted || touched.email) && emailError && styles.inputError]}
          value={email}
        />
        {(submitted || touched.email) && emailError ? <Text style={styles.fieldError}>{emailError}</Text> : null}
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Password</Text>
        <View style={[styles.passwordWrap, (submitted || touched.password) && passwordError && styles.inputError]}>
          <TextInput
            ref={passwordRef}
            autoComplete="password"
            onBlur={() => setTouched((value) => ({ ...value, password: true }))}
            onChangeText={(value) => {
              setPassword(value);
              setError(null);
            }}
            onSubmitEditing={() => void onSubmit()}
            placeholder="••••••••"
            placeholderTextColor={colors.ink4}
            returnKeyType="done"
            secureTextEntry={!passwordVisible}
            style={styles.passwordInput}
            value={password}
          />
          <Pressable
            accessibilityLabel={passwordVisible ? "Hide password" : "Show password"}
            accessibilityRole="button"
            onPress={() => setPasswordVisible((value) => !value)}
            hitSlop={8}
            style={({ pressed }) => [styles.passwordToggle, pressed && styles.pressed]}
          >
            <Text style={styles.passwordToggleText}>{passwordVisible ? "Hide" : "Show"}</Text>
          </Pressable>
        </View>
        {(submitted || touched.password) && passwordError ? <Text style={styles.fieldError}>{passwordError}</Text> : null}
      </View>

      <Button
        title={pending ? "Signing in..." : "Sign in"}
        full
        disabled={pending}
        onPress={() => void onSubmit()}
        style={styles.cta}
      />

      {onCreateAccount ? (
        <Pressable accessibilityRole="button" onPress={onCreateAccount} style={styles.linkWrap}>
          <Body style={styles.link}>New here? Create an account</Body>
        </Pressable>
      ) : null}

      <Body style={styles.footnote}>
        Forgot your password? Reset it on the Bujhchi web app.
      </Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.xxl, paddingTop: 72, gap: spacing.lg },
  brand: { color: colors.ink3, fontSize: 16, fontWeight: "600", letterSpacing: 0.2 },
  title: { fontSize: 32, fontWeight: "600", lineHeight: 38, marginTop: spacing.sm },
  subtitle: { color: colors.ink2, fontSize: 15, lineHeight: 23, marginBottom: spacing.sm },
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
  fieldGroup: { gap: spacing.xs },
  fieldError: { color: colors.clay, fontSize: 12, lineHeight: 17 },
  label: {
    color: colors.ink3,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  input: {
    backgroundColor: colors.surface2,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 15,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
  },
  inputError: { borderColor: colors.clay },
  passwordWrap: {
    alignItems: "center",
    backgroundColor: colors.surface2,
    borderColor: colors.hairline,
    borderRadius: radius.card,
    borderWidth: 1,
    flexDirection: "row",
  },
  passwordInput: {
    color: colors.ink,
    flex: 1,
    fontSize: 15,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingVertical: 14,
  },
  passwordToggle: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  passwordToggleText: { color: colors.accent, fontSize: 13, fontWeight: "600" },
  pressed: { opacity: 0.75 },
  cta: { marginTop: spacing.lg },
  linkWrap: { alignItems: "center", marginTop: spacing.xs },
  link: { color: colors.accent, fontSize: 14, textAlign: "center" },
  footnote: { color: colors.ink3, fontSize: 13, lineHeight: 20, marginTop: spacing.md, textAlign: "center" },
});
