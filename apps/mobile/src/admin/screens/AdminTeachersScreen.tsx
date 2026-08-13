import { useCallback, useEffect, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { Button, Card, Chip, ErrorState, GroupHeader, ListGroup, ListRow, Loading, Muted, NavBar, Screen, Serif } from "../../components/ui";
import { apiGet } from "../../lib/api/client";
import { colors, radius, spacing } from "../../theme/tokens";
import { StepUpActionSheet, type StepUpActionValues } from "../components/StepUpActionSheet";
import { runAdminStepUpMutation } from "../lib/step-up";

type AdminTeacher = {
  id: string;
  name: string;
  email: string | null;
  spendableBalance: number | null;
  adminBalance: number | null;
  planLabel: string;
};

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: AdminTeacher[] };

type MutationState =
  | { phase: "idle" }
  | { phase: "success"; message: string }
  | { phase: "error"; message: string };

export function AdminTeachersScreen(_props: { params: Record<string, unknown> }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [mutation, setMutation] = useState<MutationState>({ phase: "idle" });

  const load = useCallback(async () => {
    setState({ phase: "loading" });
    const suffix = query.trim() ? `?query=${encodeURIComponent(query.trim())}` : "?query=";
    const result = await apiGet<unknown>(`/api/v1/admin/teachers${suffix}`);
    if (result.ok) {
      setState({ phase: "ready", data: normalizeTeachers(result.data) });
    } else {
      setState({ phase: "error", message: result.message });
    }
  }, [query]);

  useEffect(() => {
    void load();
  }, [load]);

  const teachers = state.phase === "ready" ? state.data : [];
  const selected = teachers.find((teacher) => teacher.id === selectedId) ?? null;

  const grantCredits = async (values: StepUpActionValues) => {
    if (!selected || values.amount === null) return;
    const result = await runAdminStepUpMutation<unknown>({
      password: values.password,
      path: "/api/v1/admin/credit-grants",
      body: { teacher_id: selected.id, amount: values.amount, reason: values.reason },
    });
    if (result.ok) {
      setMutation({ phase: "success", message: `Granted ${values.amount.toLocaleString()} credits.` });
      await load();
      return;
    }
    setMutation({ phase: "error", message: result.message });
  };

  return (
    <Screen>
      <NavBar title="Teachers" subtitle="Find a teacher and grant credits" />
      <View style={styles.body}>
        <View style={styles.searchRow}>
          <TextInput
            autoCapitalize="none"
            onChangeText={setQuery}
            onSubmitEditing={() => void load()}
            placeholder="Search teachers"
            placeholderTextColor={colors.ink4}
            returnKeyType="search"
            style={styles.search}
            value={query}
          />
          <Button title="Search" kind="soft" onPress={() => void load()} />
        </View>

        {mutation.phase !== "idle" ? (
          <Card style={mutation.phase === "error" ? styles.errorCard : styles.successCard}>
            <Muted>{mutation.message}</Muted>
          </Card>
        ) : null}

        {state.phase === "loading" ? <Loading /> : null}
        {state.phase === "error" ? <ErrorState message={state.message} onRetry={() => void load()} /> : null}

        {state.phase === "ready" ? (
          <View style={styles.section}>
            <GroupHeader>Teacher list</GroupHeader>
            {teachers.length === 0 ? (
              <Card>
                <Serif style={styles.cardTitle}>No teachers found</Serif>
                <Muted>Try a name or email search.</Muted>
              </Card>
            ) : (
              <ListGroup>
                {teachers.map((teacher, index) => (
                  <ListRow
                    key={teacher.id}
                    label={teacher.name}
                    sub={teacher.email ?? "No email"}
                    trailing={selectedId === teacher.id ? <Chip tone="accent">Selected</Chip> : undefined}
                    last={index === teachers.length - 1}
                    onPress={() => {
                      setSelectedId(teacher.id);
                      setMutation({ phase: "idle" });
                    }}
                  />
                ))}
              </ListGroup>
            )}
          </View>
        ) : null}

        {selected ? (
          <Card>
            <View style={styles.detailTop}>
              <View style={styles.detailText}>
                <Serif style={styles.cardTitle}>{selected.name}</Serif>
                <Muted>{selected.email ?? "No email"}</Muted>
              </View>
              <Chip tone="sage">{selected.planLabel}</Chip>
            </View>
            <View style={styles.metrics}>
              <Metric label="Spendable" value={formatNumber(selected.spendableBalance)} />
              <Metric label="Admin balance" value={formatNumber(selected.adminBalance)} />
            </View>
            <Button title="Grant credits" onPress={() => setSheetOpen(true)} />
          </Card>
        ) : null}
      </View>

      <StepUpActionSheet
        visible={sheetOpen}
        title="Grant credits"
        body={selected ? selected.email ?? selected.name : undefined}
        amountLabel="Credits"
        submitTitle="Grant"
        onClose={() => setSheetOpen(false)}
        onSubmit={grantCredits}
      />
    </Screen>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Muted style={styles.metricLabel}>{label}</Muted>
      <Serif style={styles.metricValue}>{value}</Serif>
    </View>
  );
}

function normalizeTeachers(body: unknown): AdminTeacher[] {
  const root = asRecord(body);
  const rows =
    arrayField(root, "teachers") ??
    arrayField(root, "results") ??
    arrayField(root, "items") ??
    (Array.isArray(body) ? body : []);
  return rows.map(normalizeTeacher).filter((teacher): teacher is AdminTeacher => teacher !== null);
}

function normalizeTeacher(value: unknown): AdminTeacher | null {
  const row = asRecord(value);
  const plan = asRecord(row.plan);
  const id = stringField(row, "teacher_id") ?? stringField(row, "id");
  if (!id) return null;
  const email = stringField(row, "email");
  const name = stringField(row, "full_name") ?? stringField(row, "name") ?? email ?? "Teacher";
  const daysLeft = numberField(row, "days_left") ?? numberField(plan, "days_left");
  const planStatus = stringField(row, "plan_status") ?? stringField(plan, "status");
  return {
    id,
    name,
    email,
    spendableBalance: numberField(row, "spendable_balance") ?? numberField(plan, "spendable_balance"),
    adminBalance: numberField(row, "admin_credit_balance") ?? numberField(row, "credit_balance"),
    planLabel: daysLeft !== null ? `${daysLeft}d left` : planStatus ?? "No plan",
  };
}

function formatNumber(value: number | null): string {
  return value === null ? "--" : value.toLocaleString();
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function arrayField(row: Record<string, unknown>, key: string): unknown[] | null {
  const value = row[key];
  return Array.isArray(value) ? value : null;
}

function numberField(row: Record<string, unknown>, key: string): number | null {
  const value = row[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringField(row: Record<string, unknown>, key: string): string | null {
  const value = row[key];
  return typeof value === "string" && value.trim() ? value : null;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  searchRow: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  search: {
    backgroundColor: colors.surface,
    borderColor: colors.hairlineStrong,
    borderRadius: radius.row,
    borderWidth: 1,
    color: colors.ink,
    flex: 1,
    minHeight: 48,
    paddingHorizontal: spacing.md,
  },
  section: { gap: spacing.sm },
  cardTitle: { fontSize: 17, fontWeight: "600" },
  detailTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  detailText: { flex: 1, gap: spacing.xs },
  metrics: { flexDirection: "row", gap: spacing.sm },
  metric: { flex: 1, backgroundColor: colors.surface2, borderRadius: radius.row, padding: spacing.md, gap: spacing.xs },
  metricLabel: { fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  metricValue: { fontSize: 18, fontWeight: "600" },
  successCard: { borderColor: colors.sage },
  errorCard: { borderColor: colors.clay },
});
