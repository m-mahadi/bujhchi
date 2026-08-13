import { useCallback, useEffect, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { Button, Card, Chip, ErrorState, GroupHeader, ListGroup, ListRow, Loading, Muted, NavBar, Screen, Serif } from "../../components/ui";
import { apiGet } from "../../lib/api/client";
import { colors, radius, spacing } from "../../theme/tokens";
import { StepUpActionSheet, type StepUpActionValues } from "../components/StepUpActionSheet";
import { runAdminStepUpMutation } from "../lib/step-up";

type AdminStudent = {
  id: string;
  name: string;
  email: string | null;
  paperPacks: number | null;
  trialLabel: string;
};

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: AdminStudent[] };

type MutationState =
  | { phase: "idle" }
  | { phase: "success"; message: string }
  | { phase: "error"; message: string };

type ActionKind = "paper-pack" | "trial-reset";

export function AdminStudentsScreen(_props: { params: Record<string, unknown> }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [action, setAction] = useState<ActionKind | null>(null);
  const [mutation, setMutation] = useState<MutationState>({ phase: "idle" });

  const load = useCallback(async () => {
    setState({ phase: "loading" });
    const suffix = query.trim() ? `?query=${encodeURIComponent(query.trim())}` : "?query=";
    const result = await apiGet<unknown>(`/api/v1/admin/students${suffix}`);
    if (result.ok) {
      setState({ phase: "ready", data: normalizeStudents(result.data) });
    } else {
      setState({ phase: "error", message: result.message });
    }
  }, [query]);

  useEffect(() => {
    void load();
  }, [load]);

  const students = state.phase === "ready" ? state.data : [];
  const selected = students.find((student) => student.id === selectedId) ?? null;

  const submitAction = async (values: StepUpActionValues) => {
    if (!selected || !action) return;
    const path =
      action === "paper-pack"
        ? "/api/v1/admin/paper-pack-grants"
        : "/api/v1/admin/trial-resets";
    const body =
      action === "paper-pack"
        ? { student_id: selected.id, papers: values.amount ?? 1, reason: values.reason }
        : { student_id: selected.id, reason: values.reason };
    const result = await runAdminStepUpMutation<unknown>({
      password: values.password,
      path,
      body,
    });
    if (result.ok) {
      setMutation({
        phase: "success",
        message:
          action === "paper-pack"
            ? `Granted ${(values.amount ?? 1).toLocaleString()} paper pack${values.amount === 1 ? "" : "s"}.`
            : "Trial reset.",
      });
      await load();
      return;
    }
    setMutation({ phase: "error", message: result.message });
  };

  return (
    <Screen>
      <NavBar title="Students" subtitle="Find a student and update access" />
      <View style={styles.body}>
        <View style={styles.searchRow}>
          <TextInput
            autoCapitalize="none"
            onChangeText={setQuery}
            onSubmitEditing={() => void load()}
            placeholder="Search students"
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
            <GroupHeader>Student list</GroupHeader>
            {students.length === 0 ? (
              <Card>
                <Serif style={styles.cardTitle}>No students found</Serif>
                <Muted>Try a name or email search.</Muted>
              </Card>
            ) : (
              <ListGroup>
                {students.map((student, index) => (
                  <ListRow
                    key={student.id}
                    label={student.name}
                    sub={student.email ?? "No email"}
                    trailing={selectedId === student.id ? <Chip tone="accent">Selected</Chip> : undefined}
                    last={index === students.length - 1}
                    onPress={() => {
                      setSelectedId(student.id);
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
              <Chip tone="sage">{selected.trialLabel}</Chip>
            </View>
            <View style={styles.metrics}>
              <Metric label="Paper packs" value={formatNumber(selected.paperPacks)} />
            </View>
            <View style={styles.actions}>
              <Button title="Grant paper pack" onPress={() => setAction("paper-pack")} />
              <Button title="Reset trial" kind="ghost" onPress={() => setAction("trial-reset")} />
            </View>
          </Card>
        ) : null}
      </View>

      <StepUpActionSheet
        visible={action !== null}
        title={action === "trial-reset" ? "Reset trial" : "Grant paper pack"}
        body={selected ? selected.email ?? selected.name : undefined}
        amountLabel={action === "paper-pack" ? "Paper packs" : undefined}
        submitTitle={action === "trial-reset" ? "Reset" : "Grant"}
        onClose={() => setAction(null)}
        onSubmit={submitAction}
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

function normalizeStudents(body: unknown): AdminStudent[] {
  const root = asRecord(body);
  const rows =
    arrayField(root, "students") ??
    arrayField(root, "results") ??
    arrayField(root, "items") ??
    (Array.isArray(body) ? body : []);
  return rows.map(normalizeStudent).filter((student): student is AdminStudent => student !== null);
}

function normalizeStudent(value: unknown): AdminStudent | null {
  const row = asRecord(value);
  const id = stringField(row, "student_id") ?? stringField(row, "id");
  if (!id) return null;
  const email = stringField(row, "email");
  const name = stringField(row, "full_name") ?? stringField(row, "name") ?? email ?? "Student";
  const trialEndsAt = stringField(row, "trial_ends_at") ?? stringField(row, "trial_expires_at");
  const trialActive = row.trial_active === true;
  return {
    id,
    name,
    email,
    paperPacks:
      numberField(row, "active_papers_remaining") ??
      numberField(row, "paper_pack_balance") ??
      numberField(row, "paper_packs") ??
      numberField(row, "remaining_paper_packs"),
    trialLabel: trialActive ? "Trial active" : trialEndsAt ? "Trial set" : "No trial",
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
  actions: { gap: spacing.md },
  successCard: { borderColor: colors.sage },
  errorCard: { borderColor: colors.clay },
});
