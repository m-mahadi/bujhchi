import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";

import {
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
import { apiGet } from "../../lib/api/client";
import { colors, spacing } from "../../theme/tokens";

type AttentionFulfillment = {
  id: string;
  label: string;
  sub: string;
  status: string | null;
};

type Overview = {
  fulfillments: AttentionFulfillment[];
  deadLetterCount: number;
};

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: Overview };

export function AdminHomeScreen(_props: { params: Record<string, unknown> }) {
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setState({ phase: "loading" });
    }
    const result = await apiGet<unknown>("/api/v1/admin/overview");
    if (result.ok) {
      setState({ phase: "ready", data: normalizeOverview(result.data) });
    } else {
      setState({ phase: "error", message: result.message });
    }
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar title="Admin home" subtitle="Platform operations" leading={<Logo />} />
        <Loading />
      </Screen>
    );
  }

  if (state.phase === "error") {
    return (
      <Screen scroll={false}>
        <NavBar title="Admin home" subtitle="Platform operations" leading={<Logo />} />
        <ErrorState message={state.message} onRetry={() => void load()} />
      </Screen>
    );
  }

  const { fulfillments, deadLetterCount } = state.data;
  const empty = fulfillments.length === 0 && deadLetterCount === 0;

  return (
    <Screen scroll={false}>
      <NavBar title="Admin home" subtitle="Platform operations" leading={<Logo />} />
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.accent}
            onRefresh={() => void load(true)}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.stats}>
          <StatCard label="Fulfillments" value={fulfillments.length} note="need attention" />
          <StatCard label="Dead letters" value={deadLetterCount} note="worker queue" />
        </View>

        {empty ? (
          <Card>
            <Serif style={styles.cardTitle}>Nothing needs attention</Serif>
            <Muted>Fulfillments and worker dead letters are clear.</Muted>
          </Card>
        ) : (
          <View>
            <GroupHeader>Needs attention</GroupHeader>
            <ListGroup>
              {fulfillments.map((fulfillment, index) => (
                <ListRow
                  key={fulfillment.id}
                  label={fulfillment.label}
                  sub={fulfillment.sub}
                  trailing={fulfillment.status ? <Chip tone="straw">{fulfillment.status}</Chip> : undefined}
                  chevron={false}
                  last={index === fulfillments.length - 1 && deadLetterCount === 0}
                />
              ))}
              {deadLetterCount > 0 ? (
                <ListRow
                  label="Worker dead letters"
                  sub={`${deadLetterCount.toLocaleString()} item${deadLetterCount === 1 ? "" : "s"} need review`}
                  trailing={<Chip tone="clay">Queue</Chip>}
                  chevron={false}
                  last
                />
              ) : null}
            </ListGroup>
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

function Logo() {
  return <Serif style={styles.logo}>Bujhchi</Serif>;
}

function StatCard({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <Card style={styles.statCard}>
      <Muted style={styles.statLabel}>{label}</Muted>
      <Serif style={styles.statValue}>{value.toLocaleString()}</Serif>
      <Muted style={styles.statNote}>{note}</Muted>
    </Card>
  );
}

function normalizeOverview(body: unknown): Overview {
  const root = asRecord(body);
  const rawFulfillments =
    arrayField(root, "fulfillments_needing_attention") ??
    arrayField(root, "attention_fulfillments") ??
    arrayField(root, "fulfillments") ??
    [];
  const deadLetterCount =
    numberField(root, "dead_letter_count") ??
    numberField(root, "dead_letters_count") ??
    arrayField(root, "dead_letters")?.length ??
    0;

  return {
    deadLetterCount,
    fulfillments: rawFulfillments.map(normalizeFulfillment).filter((item): item is AttentionFulfillment => item !== null),
  };
}

function normalizeFulfillment(value: unknown): AttentionFulfillment | null {
  const row = asRecord(value);
  const id = stringField(row, "id") ?? stringField(row, "fulfillment_id") ?? stringField(row, "purchase_order_id");
  if (!id) return null;
  const email = stringField(row, "teacher_email") ?? stringField(row, "email");
  const status = stringField(row, "status");
  const reason = stringField(row, "reason") ?? stringField(row, "error") ?? stringField(row, "note");
  return {
    id,
    label: email ? `Fulfillment for ${email}` : `Fulfillment ${id.slice(0, 8)}`,
    sub: reason ?? "Manual review required",
    status,
  };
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
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.xl },
  logo: { fontSize: 17, fontWeight: "600" },
  stats: { flexDirection: "row", gap: spacing.sm },
  statCard: { flex: 1, padding: spacing.md, gap: spacing.xs },
  statLabel: { fontSize: 10, fontWeight: "700", textTransform: "uppercase" },
  statValue: { fontSize: 24, fontWeight: "600" },
  statNote: { fontSize: 11 },
  cardTitle: { fontSize: 17, fontWeight: "600" },
});
