import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";

import { Button, Card, Chip, ErrorState, GroupHeader, ListGroup, ListRow, Loading, Muted, NavBar, Screen, Serif } from "../../components/ui";
import {
  archiveTeacherAssignment,
  archiveTeacherDelivery,
  deliveryStatusLabel,
  fetchTeacherDeliveries,
  fetchTeacherHome,
  teacherWorkRows,
  type TeacherDeliveryListItem,
  type TeacherHomeResponse,
  type TeacherWorkRow,
} from "../../lib/teacher/dashboard";
import { duplicateTeacherAssignment } from "../../lib/teacher/lifecycle";
import { colors, spacing } from "../../theme/tokens";
import { DeliveryLifecycleSheet, isCancelledDeliveryStatus } from "../DeliveryLifecycleSheet";
import { useTeacherNav } from "../TeacherNavigator";

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: TeacherHomeResponse; deliveries: TeacherDeliveryListItem[]; deliveriesError: string | null };

export function TeacherAssignmentsScreen(_props: { params: Record<string, unknown> }) {
  const nav = useTeacherNav();
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [managedDeliveryId, setManagedDeliveryId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setState({ phase: "loading" });
    }
    const [homeResult, deliveriesResult] = await Promise.all([
      fetchTeacherHome(),
      fetchTeacherDeliveries({ limit: 100 }),
    ]);
    if (!homeResult.ok) {
      setState({ phase: "error", message: homeResult.message });
      setRefreshing(false);
      return;
    }
    setState({
      phase: "ready",
      data: homeResult.data,
      deliveries: deliveriesResult.ok ? deliveriesResult.data.deliveries : homeResult.data.deliveries,
      deliveriesError: deliveriesResult.ok ? null : deliveriesResult.message,
    });
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const archiveRow = async (row: TeacherWorkRow) => {
    setArchivingId(row.id);
    const result =
      row.kind === "delivery"
        ? await archiveTeacherDelivery(row.id)
        : await archiveTeacherAssignment(row.id);
    setArchivingId(null);
    if (!result.ok) {
      Alert.alert("Could not archive", result.message);
      return;
    }
    await load(true);
  };

  const confirmArchive = (row: TeacherWorkRow) => {
    const noun = row.kind === "delivery" ? "delivered assignment" : "assignment";
    Alert.alert(
      `Archive this ${noun}?`,
      row.kind === "delivery"
        ? "Students will no longer see it in their list."
        : "This draft will be removed from your work list.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Archive", style: "destructive", onPress: () => void archiveRow(row) },
      ],
    );
  };

  const duplicateRow = async (row: Extract<TeacherWorkRow, { kind: "assignment" }>) => {
    setDuplicatingId(row.id);
    setNote(null);
    const result = await duplicateTeacherAssignment(row.id);
    setDuplicatingId(null);
    if (!result.ok) {
      Alert.alert("Could not duplicate", result.message);
      return;
    }
    setNote("Copy created");
    await load(true);
  };

  if (state.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar title="Work" />
        <Loading />
      </Screen>
    );
  }

  if (state.phase === "error") {
    return (
      <Screen scroll={false}>
        <NavBar title="Work" />
        <ErrorState message={state.message} onRetry={() => void load()} />
      </Screen>
    );
  }

  const rows = teacherWorkRows(state.data, state.deliveries);
  const managedDelivery = managedDeliveryId
    ? state.deliveries.find((delivery) => delivery.id === managedDeliveryId)
    : null;

  return (
    <>
      <Screen refreshing={refreshing} onRefresh={() => void load(true)}>
        <NavBar title="Work" subtitle="Assignments and delivered results" />
        <View style={styles.body}>
          <Card>
            <Serif style={styles.title}>Create from the question bank</Serif>
            <Muted>Pick board, topic, question count, preview the paper, then deliver to a batch.</Muted>
            <Button title="New assignment" full onPress={() => nav.navigate("TeacherCreateAssignment")} />
          </Card>

          {note ? (
            <Card style={styles.noteCard}>
              <Muted>{note}</Muted>
            </Card>
          ) : null}

          <View>
            <GroupHeader>{rows.length} items</GroupHeader>
            {state.deliveriesError ? (
              <Card style={styles.warningCard}>
                <Serif style={styles.title}>Showing recent work only</Serif>
                <Muted>{state.deliveriesError}</Muted>
                <Button title="Retry full work list" kind="soft" full onPress={() => void load(true)} />
              </Card>
            ) : null}
            <ListGroup>
              {rows.length > 0 ? (
                rows.map((row, index) => {
                  const archiving = archivingId === row.id;
                  const cancelled = row.kind === "delivery" && isCancelledDeliveryStatus(row.status);
                  return (
                    <ListRow
                      key={`${row.kind}-${row.id}`}
                      label={row.title}
                      sub={`${row.context} · ${row.detail}`}
                      trailing={
                        archiving || duplicatingId === row.id ? (
                          <ActivityIndicator color={colors.accent} />
                        ) : row.kind === "delivery" ? (
                          <View style={styles.rowActions}>
                            <Chip tone={cancelled ? "ink" : row.status === "completed" ? "sage" : "accent"}>
                              {deliveryStatusLabel(row.status)}
                            </Chip>
                            <Button
                              title="Manage"
                              kind="soft"
                              size="sm"
                              onPress={() => setManagedDeliveryId(row.id)}
                            />
                          </View>
                        ) : (
                          <Button title="Duplicate" kind="soft" size="sm" onPress={() => void duplicateRow(row)} />
                        )
                      }
                      last={index === rows.length - 1}
                      chevron={row.kind === "delivery" && !cancelled}
                      onPress={
                        row.kind === "delivery" && !archiving && !cancelled
                          ? () => nav.navigate("TeacherResults", { deliveryId: row.id })
                          : undefined
                      }
                      onLongPress={!archiving && duplicatingId !== row.id ? () => confirmArchive(row) : undefined}
                    />
                  );
                })
              ) : (
                <ListRow label="No work yet" sub="Create your first question-bank assignment above." last chevron={false} />
              )}
            </ListGroup>
          </View>
        </View>
      </Screen>
      <DeliveryLifecycleSheet
        visible={managedDelivery !== null}
        deliveryId={managedDelivery?.id ?? ""}
        title={managedDelivery?.assignment_title ?? "Delivery"}
        status={managedDelivery?.status ?? ""}
        deadline={managedDelivery?.deadline ?? null}
        onClose={() => setManagedDeliveryId(null)}
        onChanged={() => load(true)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  title: { fontSize: 17, fontWeight: "600" },
  warningCard: { marginBottom: spacing.md },
  noteCard: { borderColor: colors.sageSoft, marginBottom: -spacing.md },
  rowActions: { alignItems: "flex-end", gap: spacing.xs },
});
