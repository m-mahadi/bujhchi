import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Body, Button, Screen, Serif } from "../components/ui";
import { signUpAndSignIn, type SignupRole } from "../lib/auth/signup";
import { colors, radius, spacing } from "../theme/tokens";

type SignupScreenProps = {
  onSignedIn: () => Promise<void>;
  onBackToLogin: () => void;
};

const ROLES: { value: SignupRole; label: string; blurb: string }[] = [
  { value: "student", label: "I'm a student", blurb: "Get your answers marked and see feedback." },
  { value: "teacher", label: "I'm a teacher", blurb: "Set assignments and track your batches." },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN_LENGTH = 8;

export function SignupScreen({ onSignedIn, onBackToLogin }: SignupScreenProps) {
  const [role, setRole] = useState<SignupRole | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState({ fullName: false, email: false, password: false });
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const trimmedName = fullName.trim();
  const trimmedEmail = email.trim();
  const roleError = role ? null : "Choose whether you're a student or teacher.";
  const fullNameError =
    trimmedName.length === 0
      ? "Enter your full name."
      : trimmedName.length < 2
        ? "Enter your full name."
        : null;
  const emailError =
    trimmedEmail.length === 0
      ? "Enter your email address."
      : !EMAIL_PATTERN.test(trimmedEmail)
        ? "Enter a valid email address."
        : null;
  const passwordError =
    password.length === 0
      ? "Create a password."
      : password.length < PASSWORD_MIN_LENGTH
        ? "Password must be at least 8 characters."
        : null;

  async function onSubmit() {
    if (pending) return;

    setSubmitted(true);
    if (!role || roleError || fullNameError || emailError || passwordError) {
      setError(null);
      return;
    }

    setPending(true);
    setError(null);

    const result = await signUpAndSignIn({ role, fullName, email, password });
    if (result.error) {
      setError(result.error);
      setPending(false);
      return;
    }

    // Session established — AuthGate re-checks role and routes accordingly.
    try {
      await onSignedIn();
    } finally {
      setPending(false);
    }
  }

  const roleBlurb = ROLES.find((option) => option.value === role)?.blurb ?? "Choose your role to set up the right Bujhchi account.";

  return (
    <Screen contentStyle={styles.content} keyboardAvoiding>
      <Serif style={styles.brand}>Bujhchi</Serif>
      <Serif style={styles.title}>Create your account.</Serif>
      <Body style={styles.subtitle}>{roleBlurb}</Body>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.roleRow}>
        {ROLES.map((option) => {
          const active = option.value === role;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: active }}
              onPress={() => setRole(option.value)}
              style={[styles.rolePill, active && styles.rolePillActive]}
            >
              <Text style={[styles.roleText, active && styles.roleTextActive]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {submitted && roleError ? <Text style={styles.fieldError}>{roleError}</Text> : null}

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Full name</Text>
        <TextInput
          autoCapitalize="words"
          autoComplete="name"
          onBlur={() => setTouched((value) => ({ ...value, fullName: true }))}
          onChangeText={(value) => {
            setFullName(value);
            setError(null);
          }}
          onSubmitEditing={() => emailRef.current?.focus()}
          placeholder="Your name"
          placeholderTextColor={colors.ink4}
          returnKeyType="next"
          style={[styles.input, (submitted || touched.fullName) && fullNameError && styles.inputError]}
          value={fullName}
        />
        {(submitted || touched.fullName) && fullNameError ? <Text style={styles.fieldError}>{fullNameError}</Text> : null}
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Email</Text>
        <TextInput
          ref={emailRef}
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
            autoComplete="new-password"
            onBlur={() => setTouched((value) => ({ ...value, password: true }))}
            onChangeText={(value) => {
              setPassword(value);
              setError(null);
            }}
            onSubmitEditing={() => void onSubmit()}
            placeholder="At least 8 characters"
            placeholderTextColor={colors.ink4}
            returnKeyType="done"
            secureTextEntry={!passwordVisible}
            style={styles.passwordInput}
            value={password}
          />
          <Pressable
            accessibilityLabel={passwordVisible ? "Hide password" : "Show password"}
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setPasswordVisible((value) => !value)}
            style={({ pressed }) => [styles.passwordToggle, pressed && styles.pressed]}
          >
            <Text style={styles.passwordToggleText}>{passwordVisible ? "Hide" : "Show"}</Text>
          </Pressable>
        </View>
        {(submitted || touched.password) && passwordError ? <Text style={styles.fieldError}>{passwordError}</Text> : null}
      </View>

      <Button
        title={pending ? "Creating account..." : "Create account"}
        full
        disabled={pending}
        onPress={() => void onSubmit()}
        style={styles.cta}
      />

      <Pressable accessibilityRole="button" onPress={onBackToLogin} style={styles.linkWrap}>
        <Body style={styles.link}>Already have an account? Sign in</Body>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.xxl, paddingTop: 56, gap: spacing.lg },
  brand: { fontSize: 18, fontWeight: "600" },
  title: { fontSize: 28, fontWeight: "600", lineHeight: 34 },
  subtitle: { fontSize: 15, lineHeight: 23, marginBottom: spacing.xs },
  error: {
    backgroundColor: colors.claySoft,
    borderColor: colors.clay,
    borderRadius: radius.row,
    borderWidth: 1,
    color: colors.ink,
    padding: spacing.md,
    fontSize: 13,
  },
  roleRow: { flexDirection: "row", gap: spacing.sm },
  rolePill: {
    flex: 1,
    alignItems: "center",
    backgroundColor: colors.surface2,
    borderColor: colors.hairline,
    borderRadius: radius.row,
    borderWidth: 1,
    paddingVertical: 13,
  },
  rolePillActive: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  roleText: { color: colors.ink3, fontSize: 14, fontWeight: "600" },
  roleTextActive: { color: colors.ink },
  fieldGroup: { gap: spacing.xs },
  fieldError: { color: colors.clay, fontSize: 12, lineHeight: 17 },
  label: {
    color: colors.ink3,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  input: {
    backgroundColor: colors.surface2,
    borderColor: colors.hairline,
    borderRadius: radius.row,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 15,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
  },
  inputError: { borderColor: colors.clay },
  passwordWrap: {
    alignItems: "center",
    backgroundColor: colors.surface2,
    borderColor: colors.hairline,
    borderRadius: radius.row,
    borderWidth: 1,
    flexDirection: "row",
  },
  passwordInput: {
    color: colors.ink,
    flex: 1,
    fontSize: 15,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingVertical: 13,
  },
  passwordToggle: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  passwordToggleText: { color: colors.accent, fontSize: 13, fontWeight: "600" },
  pressed: { opacity: 0.75 },
  cta: { marginTop: spacing.sm },
  linkWrap: { marginTop: spacing.xs, alignItems: "center" },
  link: { color: colors.accent, fontSize: 14 },
});
