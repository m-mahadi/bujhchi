import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  Button,
  Card,
  Chip,
  ErrorState,
  GroupHeader,
  ListGroup,
  ListRow,
  Loading,
  MarkBadge,
  Muted,
  NavBar,
  Screen,
  Serif,
} from "../../components/ui";
import {
  fetchTeacherResults,
  formatShortDate,
  resultRowStatusLabel,
  type TeacherResultCell,
  type TeacherResultsResponse,
} from "../../lib/teacher/dashboard";
import { spacing } from "../../theme/tokens";
import { DeliveryLifecycleSheet } from "../DeliveryLifecycleSheet";
import { useTeacherNav } from "../TeacherNavigator";

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: TeacherResultsResponse };

// The dense per-question grid samples the first few students so each card stays
// readable on a phone; the full per-student totals live in the rows above.
const GRID_SAMPLE = 6;

function paramString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function cellLabel(cell: TeacherResultCell): string {
  switch (cell.kind) {
    case "graded":
      return `${cell.awarded}/${cell.max}`;
    case "blank":
      return "BLK";
    case "unreadable":
      return "UR";
    case "failed":
      return "ERR";
    case "missed":
      return "--";
    default:
      return "..";
  }
}

export function TeacherResultsScreen({ params }: { params: Record<string, unknown> }) {
  const nav = useTeacherNav();
  const deliveryId = paramString(params.deliveryId);
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [managing, setManaging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (!deliveryId) {
      setState({ phase: "error", message: "Delivery was not found." });
      return;
    }
    if (refresh) {
      setRefreshing(true);
    } else {
      setState({ phase: "loading" });
    }
    const result = await fetchTeacherResults(deliveryId);
    setState(result.ok ? { phase: "ready", data: result.data } : { phase: "error", message: result.message });
    setRefreshing(false);
  }, [deliveryId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Back" title="Results" />
        <Loading />
      </Screen>
    );
  }

  if (state.phase === "error") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Back" title="Results" />
        <ErrorState message={state.message} onRetry={() => void load()} />
      </Screen>
    );
  }

  const data = state.data;

  return (
    <>
    <Screen refreshing={refreshing} onRefresh={() => void load(true)}>
      <NavBar
        onBack={() => nav.goBack()}
        backLabel="Back"
        title={data.assignment_title}
        subtitle={`${data.batch_name} · deadline ${formatShortDate(data.deadline)}`}
      />
      <View style={styles.body}>
        <Card>
          <View style={styles.resultTop}>
            <MarkBadge value={data.graded_average ?? "--"} max={data.total_max_marks} tone="accent" />
            <View style={styles.resultCopy}>
              <Serif style={styles.title}>Full results</Serif>
              <Muted>
                {data.submitted_count} of {data.student_count} submitted
              </Muted>
              <Muted>{data.columns.length} questions</Muted>
            </View>
          </View>
          <Button title="Manage delivery" kind="soft" full onPress={() => setManaging(true)} />
        </Card>

        <View>
          <GroupHeader>Student rows</GroupHeader>
          {data.grading_mode !== "ai" && !data.grades_published_at ? (
            <Muted>Grade and publish this assignment on the Bujhchi website.</Muted>
          ) : null}
          <ListGroup>
            {data.rows.length > 0 ? (
              data.rows.map((row, index) => (
                <ListRow
                  key={row.student_id}
                  label={row.student_name}
                  sub={
                    row.total_awarded === null
                      ? resultRowStatusLabel(row.row_status, data.grading_mode)
                      : `${row.total_awarded}/${data.total_max_marks} · ${row.percent ?? 0}%`
                  }
                  trailing={<Chip tone={row.row_status === "graded" ? "sage" : "ink"}>{resultRowStatusLabel(row.row_status, data.grading_mode)}</Chip>}
                  last={index === data.rows.length - 1}
                  chevron={false}
                />
              ))
            ) : (
              <ListRow label="No submission rows" sub="This delivery has no student slots." last chevron={false} />
            )}
          </ListGroup>
        </View>

        {data.columns.length > 0 ? (
          <View>
            <GroupHeader>Question grid</GroupHeader>
            <Muted style={styles.legend}>
              {data.rows.length > GRID_SAMPLE
                ? `First ${GRID_SAMPLE} of ${data.rows.length} students · `
                : ""}
              BLK blank · UR unreadable · ERR error · -- missed · .. pending
            </Muted>
            <View style={styles.grid}>
              {data.columns.map((column, columnIndex) => (
                <Card key={column.assignment_question_id} style={styles.questionCard}>
                  <Serif style={styles.questionTitle}>Q{column.question_number}</Serif>
                  <Muted>{column.max_marks} marks</Muted>
                  <View style={styles.cellWrap}>
                    {data.rows.slice(0, GRID_SAMPLE).map((row) => (
                      <Chip key={`${row.student_id}-${column.assignment_question_id}`} ghost>
                        {cellLabel(row.cells[columnIndex] ?? { kind: "pending" })}
                      </Chip>
                    ))}
                  </View>
                </Card>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </Screen>
    <DeliveryLifecycleSheet
      visible={managing}
      deliveryId={deliveryId ?? ""}
      title={data.assignment_title}
      status="published"
      deadline={data.deadline}
      onClose={() => setManaging(false)}
      onChanged={() => load(true)}
    />
    </>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  resultTop: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  resultCopy: { flex: 1, gap: 2 },
  title: { fontSize: 18, fontWeight: "600" },
  legend: { fontSize: 11, marginBottom: spacing.sm },
  grid: { gap: spacing.md },
  questionCard: { gap: spacing.xs },
  questionTitle: { fontSize: 17, fontWeight: "600" },
  cellWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginTop: spacing.xs },
});
