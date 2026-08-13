import { useRef, useState, type RefObject } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Body, Button, Card, NavBar, Screen } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { networkErrorMessage } from "../lib/auth/errors";
import { getCurrentUserEmail } from "../lib/auth/session";
import { getSupabaseClient } from "../lib/supabase/client";
import { colors, radius, spacing } from "../theme/tokens";

const PASSWORD_MIN_LENGTH = 8;

export function ChangePasswordScreen(_props: ScreenProps) {
  const nav = useNav();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState({
    current: null as string | null,
    next: null as string | null,
    confirm: null as string | null,
  });
  const [visible, setVisible] = useState({ current: false, next: false, confirm: false });
  const [busy, setBusy] = useState(false);
  const nextRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  const validate = () => {
    const nextErrors = {
      current: current.length === 0 ? "Enter your current password." : null,
      next:
        next.length === 0
          ? "Enter a new password."
          : next.length < PASSWORD_MIN_LENGTH
            ? "New password needs at least 8 characters."
            : next === current
              ? "Use a password that's different from your current one."
              : null,
      confirm:
        confirm.length === 0
          ? "Confirm your new password."
          : next !== confirm
            ? "Passwords don't match."
            : null,
    };

    setFieldErrors(nextErrors);
    return !nextErrors.current && !nextErrors.next && !nextErrors.confirm;
  };

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (!validate()) return;

    setBusy(true);
    const client = getSupabaseClient();

    // Verify the current password before changing anything.
    const email = await getCurrentUserEmail();
    if (!email) {
      setBusy(false);
      setError("Session expired. Sign in again, then change your password.");
      return;
    }
    try {
      const check = await client.auth.signInWithPassword({ email, password: current });
      if (check.error) {
        setBusy(false);
        if (check.error.code === "invalid_credentials" || check.error.code === "invalid_grant") {
          setFieldErrors((value) => ({ ...value, current: "Wrong current password." }));
        } else {
          setError(check.error.message || "Couldn't verify your current password. Try again.");
        }
        return;
      }
    } catch {
      setBusy(false);
      setError(networkErrorMessage());
      return;
    }

    try {
      const update = await client.auth.updateUser({ password: next });
      setBusy(false);
      if (update.error) {
        setError(update.error.message || "Couldn't change your password. Try again.");
        return;
      }
    } catch {
      setBusy(false);
      setError(networkErrorMessage());
      return;
    }
    Alert.alert("Password changed", "Use the new password next time you sign in.", [
      { text: "Done", onPress: () => nav.goBack() },
    ]);
  };

  return (
    <Screen keyboardAvoiding>
      <NavBar onBack={() => nav.goBack()} backLabel="Profile" title="Change password" />
      <View style={styles.body}>
        <Card>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Field
            label="Current password"
            value={current}
            onChangeText={(value) => {
              setCurrent(value);
              setError(null);
              setFieldErrors((currentErrors) => ({ ...currentErrors, current: null }));
            }}
            placeholder="Your current password"
            returnKeyType="next"
            onSubmitEditing={() => nextRef.current?.focus()}
            error={fieldErrors.current}
            visible={visible.current}
            onToggleVisible={() => setVisible((value) => ({ ...value, current: !value.current }))}
          />
          <Field
            inputRef={nextRef}
            label="New password"
            value={next}
            onChangeText={(value) => {
              setNext(value);
              setError(null);
              setFieldErrors((currentErrors) => ({ ...currentErrors, next: null, confirm: null }));
            }}
            placeholder="At least 8 characters"
            returnKeyType="next"
            onSubmitEditing={() => confirmRef.current?.focus()}
            error={fieldErrors.next}
            visible={visible.next}
            onToggleVisible={() => setVisible((value) => ({ ...value, next: !value.next }))}
          />
          <Field
            inputRef={confirmRef}
            label="Confirm new password"
            value={confirm}
            onChangeText={(value) => {
              setConfirm(value);
              setError(null);
              setFieldErrors((currentErrors) => ({ ...currentErrors, confirm: null }));
            }}
            placeholder="Type it again"
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
            error={fieldErrors.confirm}
            visible={visible.confirm}
            onToggleVisible={() => setVisible((value) => ({ ...value, confirm: !value.confirm }))}
          />
          <Button
            title={busy ? "Changing password..." : "Change password"}
            full
            disabled={busy}
            onPress={() => void submit()}
          />
        </Card>
      </View>
    </Screen>
  );
}

function Field({
  inputRef,
  label,
  value,
  onChangeText,
  placeholder,
  returnKeyType,
  onSubmitEditing,
  error,
  visible,
  onToggleVisible,
}: {
  inputRef?: RefObject<TextInput | null>;
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  returnKeyType?: "done" | "next";
  onSubmitEditing?: () => void;
  error?: string | null;
  visible: boolean;
  onToggleVisible: () => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.inputWrap, error && styles.inputError]}>
        <TextInput
          ref={inputRef}
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmitEditing}
          placeholder={placeholder}
          placeholderTextColor={colors.ink4}
          returnKeyType={returnKeyType}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Pressable
          accessibilityLabel={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          accessibilityRole="button"
          hitSlop={8}
          onPress={onToggleVisible}
          style={({ pressed }) => [styles.passwordToggle, pressed && styles.pressed]}
        >
          <Text style={styles.passwordToggleText}>{visible ? "Hide" : "Show"}</Text>
        </Pressable>
      </View>
      {error ? <Body style={styles.hint}>{error}</Body> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  field: { gap: spacing.xs, marginBottom: spacing.sm },
  fieldLabel: { color: colors.ink2, fontWeight: "600", fontSize: 12 },
  error: {
    backgroundColor: colors.claySoft,
    borderColor: colors.clay,
    borderRadius: radius.row,
    borderWidth: 1,
    color: colors.ink,
    padding: spacing.md,
    fontSize: 13,
  },
  inputWrap: {
    alignItems: "center",
    backgroundColor: colors.surface2,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.row,
    flexDirection: "row",
  },
  input: {
    flex: 1,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    color: colors.ink,
    fontSize: 15,
  },
  inputError: { borderColor: colors.clay },
  passwordToggle: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  passwordToggleText: { color: colors.accent, fontSize: 13, fontWeight: "600" },
  pressed: { opacity: 0.75 },
  hint: { color: colors.clay, fontSize: 12 },
});
