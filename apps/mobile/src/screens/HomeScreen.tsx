import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
  Body,
  Button,
  Card,
  Chip,
  ErrorState,
  GroupHeader,
  Initials,
  ListGroup,
  ListRow,
  Loading,
  Muted,
  NavBar,
  Screen,
  Serif,
} from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { getCurrentUserEmail } from "../lib/auth/session";
import { fetchStudentDeliveries, formatDeadline } from "../lib/student/deliveries";
import type { StudentDeliveryListItem } from "../lib/student/deliveries";
import { deliveryStatus, hasResults, isOpenForWork } from "../lib/student/status";
import { batchStatusLabel, fetchMyBatches, type StudentBatchSummary } from "../lib/student/batches";
import { colors, radius, spacing } from "../theme/tokens";

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; deliveries: StudentDeliveryListItem[] };

function displayName(email: string | null): string {
  if (!email) return "there";
  const local = email.split("@")[0] ?? "";
  const cleaned = local.replace(/[._-]+/g, " ").trim();
  if (!cleaned) return "there";
  return cleaned
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function HomeScreen(_props: ScreenProps) {
  const nav = useNav();
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [email, setEmail] = useState<string | null>(null);
  const [batches, setBatches] = useState<StudentBatchSummary[] | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setState({ phase: "loading" });
    }
    const [deliveriesResult, batchesResult] = await Promise.all([
      fetchStudentDeliveries(),
      fetchMyBatches(),
    ]);
    if (deliveriesResult.ok) {
      setState({ phase: "ready", deliveries: deliveriesResult.data });
    } else {
      setState({ phase: "error", message: deliveriesResult.message });
    }
    if (batchesResult.ok) {
      setBatches(batchesResult.data);
      setBatchError(null);
    } else {
      setBatches(null);
      setBatchError(batchesResult.message);
    }
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
    void getCurrentUserEmail().then(setEmail);
  }, [load]);

  const name = displayName(email);
  const open =
    state.phase === "ready" ? state.deliveries.filter((d) => isOpenForWork(d.submission_status)) : [];
  const ready =
    state.phase === "ready" ? state.deliveries.filter((d) => hasResults(d.submission_status)) : [];
  // Submitted / being-marked deliveries must stay visible; previously they
  // fell between "open" and "ready" and vanished from Home entirely.
  const inFlight =
    state.phase === "ready"
      ? state.deliveries.filter(
          (d) =>
            d.submission_status === "submitted" ||
            d.submission_status === "locked_for_processing",
        )
      : [];

  // Only judge "caught up" once the list has actually loaded; otherwise the
  // title flashes "You're all caught up." over the loading spinner.
  const greeting =
    state.phase !== "ready"
      ? "Your work"
      : open.length === 0
        ? "You're all caught up."
        : open.length === 1
          ? "One assignment is waiting."
          : `${open.length} assignments are waiting.`;

  return (
    <Screen refreshing={refreshing} onRefresh={() => void load(true)}>
      <NavBar
        title={greeting}
        subtitle={`Hello, ${name}`}
        leading={<Logo />}
        trailing={
          <>
            <Pressable
              accessibilityLabel="Notifications"
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => nav.navigate("Notifications")}
              style={styles.alertPill}
            >
              <Text style={styles.alertText}>Alerts</Text>
            </Pressable>
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => nav.switchTab("profile")}>
              <Initials name={name} size={30} />
            </Pressable>
          </>
        }
      />

      {state.phase === "loading" ? <Loading /> : null}
      {state.phase === "error" ? <ErrorState message={state.message} onRetry={() => void load()} /> : null}

      {state.phase === "ready" ? (
        <View style={styles.body}>
          {open.length > 0 ? (
            <View style={styles.section}>
              {open.map((d) => (
                <Card key={d.delivery_id} onPress={() => nav.navigate("AssignmentDetail", { deliveryId: d.delivery_id })}>
                  <View style={styles.cardTop}>
                    <Chip ghost>{d.batch_name}</Chip>
                    <Chip tone="accent">Due {formatDeadline(d.deadline)}</Chip>
                  </View>
                  <Serif style={styles.cardTitle}>{d.assignment_title}</Serif>
                  <View style={styles.assignmentMeta}>
                    <Muted>
                      {d.question_count} questions · {d.total_max_marks} marks
                    </Muted>
                  </View>
                  <Button
                    title={d.submission_status === "in_progress" ? "Continue →" : "Start →"}
                    full
                    style={styles.cardCta}
                    onPress={() => nav.navigate("AssignmentDetail", { deliveryId: d.delivery_id })}
                  />
                </Card>
              ))}
            </View>
          ) : (
            <Card>
              <Serif style={styles.cardTitle}>Nothing due right now</Serif>
              <Muted>When your teacher delivers an assignment, it shows up here.</Muted>
            </Card>
          )}

          {inFlight.length > 0 ? (
            <View>
              <GroupHeader>Handed in</GroupHeader>
              <ListGroup>
                {inFlight.map((d, i) => {
                  const s = deliveryStatus(d.submission_status);
                  return (
                    <ListRow
                      key={d.delivery_id}
                      label={d.assignment_title}
                      sub={`${d.batch_name} · ${s.label}`}
                      last={i === inFlight.length - 1}
                      onPress={() => nav.navigate("AssignmentDetail", { deliveryId: d.delivery_id })}
                    />
                  );
                })}
              </ListGroup>
            </View>
          ) : null}

          {ready.length > 0 ? (
            <View>
              <GroupHeader>Feedback ready</GroupHeader>
              <View style={styles.section}>
                {ready.map((d) => {
                  const s = deliveryStatus(d.submission_status);
                  return (
                    <Card key={d.delivery_id} onPress={() => nav.navigate("Feedback", { deliveryId: d.delivery_id })}>
                      <View style={styles.feedbackRow}>
                        <Initials name="✓" size={48} tone={s.tone} />
                        <View style={styles.feedbackText}>
                          <Serif style={styles.feedbackTitle}>{d.assignment_title}</Serif>
                          <Muted>{d.batch_name}</Muted>
                        </View>
                        <Text style={styles.read}>Read</Text>
                      </View>
                    </Card>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* Practice teaser → Practice tab */}
          <Pressable onPress={() => nav.switchTab("practice")} style={({ pressed }) => [styles.teaser, pressed && { opacity: 0.85 }]}>
            <Chip tone="accent">Practice papers</Chip>
            <Serif style={styles.teaserTitle}>Practice past papers on your own.</Serif>
            <Body style={styles.teaserBody}>Upload any paper. Get marked instantly, per question.</Body>
            <Button title="Open practice" kind="soft" size="sm" style={styles.teaserCta} onPress={() => nav.switchTab("practice")} />
          </Pressable>

          {/* Your batches (real enrollments) */}
          <View>
            <GroupHeader action="Join" onAction={() => nav.navigate("JoinBatch")}>
              Your batches
            </GroupHeader>
            {batchError ? (
              <Card>
                <Serif style={styles.cardTitle}>Couldn't load your batches</Serif>
                <Muted>{batchError}</Muted>
                <Button title="Retry batches" kind="soft" full style={styles.cardCta} onPress={() => void load(true)} />
              </Card>
            ) : (
              <ListGroup>
                {batches && batches.length > 0 ? (
                  batches.map((b, i) => (
                    <ListRow
                      key={b.enrollment_id}
                      leading={<Initials name={b.teacher_name || b.batch_name} size={36} />}
                      label={`${b.batch_name} · ${b.subject}`}
                      sub={`${b.teacher_name || "Teacher"} · ${batchStatusLabel(b.status)}`}
                      last={i === batches.length - 1}
                      onPress={() => nav.switchTab("profile")}
                    />
                  ))
                ) : (
                  <ListRow
                    label="Join your first batch"
                    sub="Enter the code your teacher gave you"
                    last
                    onPress={() => nav.navigate("JoinBatch")}
                  />
                )}
              </ListGroup>
            )}
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

function Logo() {
  return <Serif style={styles.logo}>Bujhchi</Serif>;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xxl },
  section: { gap: spacing.md },
  logo: { fontSize: 17, fontWeight: "600" },
  alertPill: {
    alignItems: "center",
    backgroundColor: colors.surface2,
    borderColor: colors.hairline,
    borderRadius: radius.pill,
    borderWidth: 1,
    height: 30,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  alertText: { color: colors.ink2, fontSize: 12, fontWeight: "600" },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm },
  cardTitle: { fontSize: 19, fontWeight: "600", lineHeight: 25, marginTop: spacing.sm },
  assignmentMeta: { marginTop: spacing.xxs },
  cardCta: { marginTop: spacing.md },
  feedbackRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  feedbackText: { flex: 1, gap: spacing.xs },
  feedbackTitle: { fontSize: 16, fontWeight: "600", lineHeight: 21 },
  read: { color: colors.accent, fontSize: 13, fontWeight: "600" },
  teaser: {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.sm,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 2,
  },
  teaserTitle: { fontSize: 18, fontWeight: "600", lineHeight: 24 },
  teaserBody: { fontSize: 13, lineHeight: 20 },
  teaserCta: { alignSelf: "flex-start" },
});
