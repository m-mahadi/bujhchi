import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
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
} from "../../components/ui";
import {
  deliveryStatusLabel,
  fetchTeacherHome,
  teacherWorkRows,
  type TeacherHomeResponse,
} from "../../lib/teacher/dashboard";
import { colors, spacing } from "../../theme/tokens";
import { isCancelledDeliveryStatus } from "../DeliveryLifecycleSheet";
import { useTeacherNav } from "../TeacherNavigator";

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: TeacherHomeResponse };

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

function pluralize(count: number, singular: string): string {
  return count === 1 ? singular : `${singular}s`;
}

export function TeacherHomeScreen(_props: { params: Record<string, unknown> }) {
  const nav = useTeacherNav();
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setState({ phase: "loading" });
    }
    const result = await fetchTeacherHome();
    setState(result.ok ? { phase: "ready", data: result.data } : { phase: "error", message: result.message });
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar title="Teacher home" leading={<Logo />} />
        <Loading />
      </Screen>
    );
  }

  if (state.phase === "error") {
    return (
      <Screen scroll={false}>
        <NavBar title="Teacher home" leading={<Logo />} />
        <ErrorState message={state.message} onRetry={() => void load()} />
      </Screen>
    );
  }

  const home = state.data;
  const totalStudents = home.batches.reduce((sum, batch) => sum + batch.active_enrollment_count, 0);
  const openDeliveries = home.deliveries.filter((delivery) =>
    ["open", "published"].includes(delivery.status),
  );
  const heldDeliveries = home.deliveries.filter((delivery) => delivery.status === "held");
  const draftAssignments = home.assignments.filter(
    (assignment) => assignment.status !== "ready" && assignment.status !== "ready_to_deliver",
  );
  const latestWork = teacherWorkRows(home).slice(0, 5);

  return (
    <Screen refreshing={refreshing} onRefresh={() => void load(true)}>
      <NavBar
        title={`Good to see you, ${firstName(home.teacher.full_name)}.`}
        subtitle="Your teacher workspace"
        leading={<Logo />}
        trailing={
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => nav.switchTab("profile")}>
            <Initials name={home.teacher.full_name} size={30} />
          </Pressable>
        }
      />

      <View style={styles.body}>
        <View style={styles.stats}>
          <StatCard label="Batches" value={home.batches.length} note={`${totalStudents} ${pluralize(totalStudents, "student")}`} />
          <StatCard label="Open" value={openDeliveries.length} note="collecting answers" />
          <StatCard
            label="Credits"
            value={home.plan?.spendable_balance ?? 0}
            note={home.plan ? `${home.plan.days_left}d left` : "no plan"}
          />
        </View>

        {heldDeliveries.length > 0 || draftAssignments.length > 0 ? (
          <View>
            <GroupHeader>Needs attention</GroupHeader>
            <ListGroup>
              {heldDeliveries.slice(0, 3).map((delivery, index) => (
                <ListRow
                  key={delivery.id}
                  label={delivery.assignment_title}
                  sub={`${delivery.batch_name} · grading held`}
                  trailing={<Chip tone="clay">Held</Chip>}
                  last={index === heldDeliveries.slice(0, 3).length - 1 && draftAssignments.length === 0}
                  onPress={() => nav.navigate("TeacherResults", { deliveryId: delivery.id })}
                />
              ))}
              {draftAssignments.slice(0, 3).map((assignment, index) => (
                <ListRow
                  key={assignment.id}
                  label={assignment.title}
                  sub={`${assignment.subject || "Assignment"} · use the web app to finish review`}
                  trailing={<Chip tone="straw">Draft</Chip>}
                  last={index === draftAssignments.slice(0, 3).length - 1}
                  chevron={false}
                />
              ))}
            </ListGroup>
          </View>
        ) : null}

        <View>
          <GroupHeader action="All" onAction={() => nav.switchTab("batches")}>
            Your batches
          </GroupHeader>
          <View style={styles.section}>
            {home.batches.slice(0, 4).map((batch) => (
              <Card key={batch.id} onPress={() => nav.navigate("TeacherBatchDetail", { batchId: batch.id })}>
                <View style={styles.rowTop}>
                  <Serif style={styles.cardTitle}>{batch.name}</Serif>
                  <Chip ghost>{batch.subject}</Chip>
                </View>
                <Muted>
                  {batch.active_enrollment_count} {pluralize(batch.active_enrollment_count, "student")} · join {batch.join_code}
                </Muted>
              </Card>
            ))}
            {home.batches.length === 0 ? (
              <Card>
                <Serif style={styles.cardTitle}>No batches yet</Serif>
                <Muted>Create your first batch from the Batches tab.</Muted>
              </Card>
            ) : null}
          </View>
        </View>

        <View>
          <GroupHeader action="All" onAction={() => nav.switchTab("work")}>
            Recent work
          </GroupHeader>
          <ListGroup>
            {latestWork.length > 0 ? (
              latestWork.map((row, index) => {
                const cancelled = row.kind === "delivery" && isCancelledDeliveryStatus(row.status);
                return (
                  <ListRow
                    key={`${row.kind}-${row.id}`}
                    label={row.title}
                    sub={`${row.context} · ${row.detail}`}
                    trailing={
                      <Chip tone={cancelled ? "ink" : row.status === "completed" ? "sage" : "accent"}>
                        {deliveryStatusLabel(row.status)}
                      </Chip>
                    }
                    last={index === latestWork.length - 1}
                    chevron={row.kind === "delivery" && !cancelled}
                    onPress={
                      row.kind === "delivery" && !cancelled
                        ? () => nav.navigate("TeacherResults", { deliveryId: row.id })
                        : undefined
                    }
                  />
                );
              })
            ) : (
              <ListRow label="No assignments yet" sub="Create one from the Work tab." last chevron={false} />
            )}
          </ListGroup>
        </View>
      </View>
    </Screen>
  );
}

function Logo() {
  return <Serif style={styles.logo}>Bujhchi</Serif>;
}

function StatCard({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <Card style={styles.statCard}>
      <Text style={styles.statLabel}>{label}</Text>
      <Serif style={styles.statValue}>{value.toLocaleString()}</Serif>
      <Muted style={styles.statNote}>{note}</Muted>
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  logo: { fontSize: 17, fontWeight: "600" },
  stats: { flexDirection: "row", gap: spacing.sm },
  statCard: { flex: 1, padding: spacing.md, gap: 2 },
  statLabel: { color: colors.ink3, fontSize: 10, fontWeight: "700", textTransform: "uppercase" },
  statValue: { fontSize: 24, fontWeight: "600" },
  statNote: { fontSize: 11 },
  section: { gap: spacing.md },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  cardTitle: { flex: 1, fontSize: 17, fontWeight: "600" },
});
