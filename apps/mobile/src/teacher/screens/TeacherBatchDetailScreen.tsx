import { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import * as Clipboard from "expo-clipboard";

import {
  Body,
  Button,
  Card,
  Chip,
  ErrorState,
  GroupHeader,
  ListGroup,
  ListRow,
  Loading,
  Muted,
  NavBar,
  Screen,
  Serif,
} from "../../components/ui";
import {
  acceptEnrollment,
  archiveTeacherBatch,
  deliveryStatusLabel,
  fetchTeacherBatch,
  formatShortDate,
  regenerateTeacherBatchJoinCode,
  rejectEnrollment,
  type TeacherBatchDetailResponse,
  type TeacherBatchPendingEnrollment,
} from "../../lib/teacher/dashboard";
import { colors, radius, spacing } from "../../theme/tokens";
import { DeliveryLifecycleSheet, isCancelledDeliveryStatus } from "../DeliveryLifecycleSheet";
import { useTeacherNav } from "../TeacherNavigator";

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: TeacherBatchDetailResponse };

function paramString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function TeacherBatchDetailScreen({ params }: { params: Record<string, unknown> }) {
  const nav = useTeacherNav();
  const batchId = paramString(params.batchId);
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [mutating, setMutating] = useState<string | null>(null);
  const [managedDeliveryId, setManagedDeliveryId] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (!batchId) {
      setState({ phase: "error", message: "Batch was not found." });
      return;
    }
    if (refresh) {
      setRefreshing(true);
    } else {
      setState({ phase: "loading" });
    }
    const result = await fetchTeacherBatch(batchId);
    setState(result.ok ? { phase: "ready", data: result.data } : { phase: "error", message: result.message });
    setRefreshing(false);
  }, [batchId]);

  useEffect(() => {
    void load();
  }, [load]);

  const respond = async (pending: TeacherBatchPendingEnrollment, action: "accept" | "reject") => {
    setMutating(pending.enrollment_id);
    const result =
      action === "accept"
        ? await acceptEnrollment(pending.enrollment_id)
        : await rejectEnrollment(pending.enrollment_id);
    setMutating(null);
    if (!result.ok) {
      Alert.alert("Could not update request", result.message);
      return;
    }
    await load();
  };

  const copyJoinCode = () => {
    if (state.phase !== "ready") return;
    void Clipboard.setStringAsync(state.data.join_code);
    Alert.alert("Copied", `Join code ${state.data.join_code} copied to clipboard.`);
  };

  const rotateJoinCode = async () => {
    if (!batchId || state.phase !== "ready") return;
    setRegenerating(true);
    const result = await regenerateTeacherBatchJoinCode(batchId);
    setRegenerating(false);
    if (!result.ok) {
      Alert.alert("Could not regenerate code", result.message);
      return;
    }
    const rejected = result.data.rejected_enrollment_count;
    Alert.alert(
      "Join code regenerated",
      `New code: ${result.data.join_code}.${rejected > 0 ? ` ${rejected} pending request${rejected === 1 ? "" : "s"} rejected.` : ""}`,
    );
    await load();
  };

  const confirmRotate = () => {
    Alert.alert(
      "Regenerate join code?",
      "The old code will stop working immediately and any pending join requests will be rejected.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Regenerate", style: "destructive", onPress: () => void rotateJoinCode() },
      ],
    );
  };

  const archiveBatch = async () => {
    if (!batchId) return;
    setArchiving(true);
    const result = await archiveTeacherBatch(batchId);
    setArchiving(false);
    if (!result.ok) {
      Alert.alert("Could not archive batch", result.message);
      return;
    }
    nav.goBack();
  };

  const confirmArchive = () => {
    Alert.alert(
      "Archive this batch?",
      "It will disappear from your batch list. Students already joined will no longer see it.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Archive", style: "destructive", onPress: () => void archiveBatch() },
      ],
    );
  };

  if (state.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Back" title="Batch" />
        <Loading />
      </Screen>
    );
  }

  if (state.phase === "error") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Back" title="Batch" />
        <ErrorState message={state.message} onRetry={() => void load()} />
      </Screen>
    );
  }

  const batch = state.data;
  const managedDelivery = managedDeliveryId
    ? batch.deliveries.find((delivery) => delivery.delivery_id === managedDeliveryId)
    : null;

  return (
    <>
    <Screen refreshing={refreshing} onRefresh={() => void load(true)}>
      <NavBar onBack={() => nav.goBack()} backLabel="Back" title={batch.name} subtitle={batch.subject} />
      <View style={styles.body}>
        <Card>
          <View style={styles.heroTop}>
            <View style={styles.heroText}>
              <Serif style={styles.title}>{batch.name}</Serif>
              <Muted>{batch.description || "Batch report hub"}</Muted>
            </View>
            <Chip tone={batch.status === "active" ? "sage" : "ink"}>{batch.status}</Chip>
          </View>
          <View style={styles.joinCard}>
            <View style={styles.joinRow}>
              <View>
                <Muted>Join code</Muted>
                <Serif style={styles.joinCode}>{batch.join_code}</Serif>
              </View>
              <Button title="Copy" size="sm" kind="soft" onPress={copyJoinCode} />
            </View>
            <Button
              title="Regenerate code"
              kind="ghost"
              size="sm"
              full
              disabled={regenerating}
              loading={regenerating}
              onPress={confirmRotate}
            />
          </View>
          <View style={styles.summaryRow}>
            <Summary label="Students" value={batch.roster.length} />
            <Summary label="Pending" value={batch.pending.length} />
            <Summary label="Reports" value={batch.deliveries.length} />
          </View>
        </Card>

        <View>
          <GroupHeader>Delivered work</GroupHeader>
          <ListGroup>
            {batch.deliveries.length > 0 ? (
              batch.deliveries.map((delivery, index) => {
                const cancelled = isCancelledDeliveryStatus(delivery.status);
                return (
                  <ListRow
                    key={delivery.delivery_id}
                    label={delivery.assignment_title}
                    sub={`${deliveryStatusLabel(delivery.status)} · deadline ${formatShortDate(delivery.deadline)}`}
                    trailing={
                      <View style={styles.rowActions}>
                        <Chip tone={cancelled ? "ink" : delivery.status === "completed" ? "sage" : "accent"}>
                          {deliveryStatusLabel(delivery.status)}
                        </Chip>
                        <Button
                          title="Manage"
                          kind="soft"
                          size="sm"
                          onPress={() => setManagedDeliveryId(delivery.delivery_id)}
                        />
                      </View>
                    }
                    last={index === batch.deliveries.length - 1}
                    chevron={!cancelled}
                    onPress={
                      cancelled
                        ? undefined
                        : () => nav.navigate("TeacherResults", { deliveryId: delivery.delivery_id })
                    }
                  />
                );
              })
            ) : (
              <ListRow label="Nothing delivered yet" sub="Create and deliver an assignment from the Work tab." last chevron={false} />
            )}
          </ListGroup>
        </View>

        <View>
          <GroupHeader>Students</GroupHeader>
          <ListGroup>
            {batch.roster.length > 0 ? (
              batch.roster.map((student, index) => (
                <ListRow
                  key={student.enrollment_id}
                  label={student.student_name}
                  sub={`Joined ${formatShortDate(student.joined_at)}`}
                  last={index === batch.roster.length - 1}
                  chevron={false}
                />
              ))
            ) : (
              <ListRow label="No students yet" sub="Share the join code above." last chevron={false} />
            )}
          </ListGroup>
        </View>

        <View>
          <GroupHeader>Join requests</GroupHeader>
          {batch.pending.length > 0 ? (
            <View style={styles.pendingStack}>
              {batch.pending.map((pending) => (
                <Card key={pending.enrollment_id}>
                  <View style={styles.pendingTop}>
                    <View style={styles.heroText}>
                      <Serif style={styles.pendingName}>{pending.student_name}</Serif>
                      <Muted>Requested {formatShortDate(pending.requested_at)}</Muted>
                    </View>
                    <Chip tone="straw">Waiting</Chip>
                  </View>
                  <View style={styles.buttonRow}>
                    <Button
                      title="Accept"
                      kind="accent"
                      size="sm"
                      loading={mutating === pending.enrollment_id}
                      onPress={() => void respond(pending, "accept")}
                      style={styles.rowButton}
                    />
                    <Button
                      title="Decline"
                      kind="ghost"
                      size="sm"
                      disabled={mutating === pending.enrollment_id}
                      onPress={() => void respond(pending, "reject")}
                      style={styles.rowButton}
                    />
                  </View>
                </Card>
              ))}
            </View>
          ) : (
            <Card>
              <Body>No pending requests.</Body>
            </Card>
          )}
        </View>

        <Button
          title="Archive batch"
          kind="danger"
          full
          disabled={archiving}
          loading={archiving}
          onPress={confirmArchive}
        />
      </View>
    </Screen>
    <DeliveryLifecycleSheet
      visible={managedDelivery !== null}
      deliveryId={managedDelivery?.delivery_id ?? ""}
      title={managedDelivery?.assignment_title ?? "Delivery"}
      status={managedDelivery?.status ?? ""}
      deadline={managedDelivery?.deadline ?? null}
      onClose={() => setManagedDeliveryId(null)}
      onChanged={() => load(true)}
    />
    </>
  );
}

function Summary({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.summary}>
      <Serif style={styles.summaryValue}>{value}</Serif>
      <Muted style={styles.summaryLabel}>{label}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  heroTop: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  heroText: { flex: 1, gap: 3 },
  title: { fontSize: 21, fontWeight: "600" },
  joinCard: {
    borderColor: colors.hairline,
    borderRadius: radius.row,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  joinRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.md },
  joinCode: { fontSize: 24, fontWeight: "700" },
  summaryRow: { flexDirection: "row", gap: spacing.sm },
  summary: { flex: 1 },
  summaryValue: { fontSize: 21, fontWeight: "600" },
  summaryLabel: { fontSize: 11 },
  pendingStack: { gap: spacing.md },
  pendingTop: { flexDirection: "row", gap: spacing.md, alignItems: "center" },
  pendingName: { fontSize: 16, fontWeight: "600" },
  buttonRow: { flexDirection: "row", gap: spacing.sm },
  rowButton: { flex: 1 },
  rowActions: { alignItems: "flex-end", gap: spacing.xs },
});
