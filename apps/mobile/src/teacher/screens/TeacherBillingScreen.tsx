import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Card, ErrorState, GroupHeader, ListGroup, ListRow, Loading, Muted, NavBar, Screen, Serif } from "../../components/ui";
import {
  fetchTeacherBilling,
  formatMoney,
  formatShortDate,
  type TeacherBillingResponse,
} from "../../lib/teacher/dashboard";
import { spacing } from "../../theme/tokens";

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: TeacherBillingResponse };

export function TeacherBillingScreen(_props: { params: Record<string, unknown> }) {
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setState({ phase: "loading" });
    }
    const result = await fetchTeacherBilling();
    setState(result.ok ? { phase: "ready", data: result.data } : { phase: "error", message: result.message });
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar title="Billing" />
        <Loading />
      </Screen>
    );
  }

  if (state.phase === "error") {
    return (
      <Screen scroll={false}>
        <NavBar title="Billing" />
        <ErrorState message={state.message} onRetry={() => void load()} />
      </Screen>
    );
  }

  const { billing, receipts } = state.data;

  return (
    <Screen refreshing={refreshing} onRefresh={() => void load(true)}>
      <NavBar title="Billing" subtitle="Credits and receipts" />
      <View style={styles.body}>
        <Card>
          <Muted>Spendable credits</Muted>
          <Serif style={styles.balance}>{billing.spendable_balance.toLocaleString()}</Serif>
          <Muted>
            {billing.active_plan_expires_at
              ? `Plan expires ${formatShortDate(billing.active_plan_expires_at)}`
              : "No active plan"}
          </Muted>
        </Card>

        <Card>
          <Serif style={styles.title}>Buy credits on the web app.</Serif>
          <Muted>Receipts sync here after checkout or manual admin grants are fulfilled.</Muted>
        </Card>

        <View>
          <GroupHeader>Receipts</GroupHeader>
          <ListGroup>
            {receipts.length > 0 ? (
              receipts.map((receipt, index) => (
                <ListRow
                  key={receipt.id}
                  label={receipt.product_name}
                  sub={`${formatMoney(receipt.amount_paisa)} · ${receipt.status} · ${formatShortDate(receipt.paid_at ?? receipt.created_at)}`}
                  last={index === receipts.length - 1}
                  chevron={false}
                />
              ))
            ) : (
              <ListRow label="No receipts yet" sub="Paid or refunded orders will appear here." last chevron={false} />
            )}
          </ListGroup>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  balance: { fontSize: 34, fontWeight: "700" },
  title: { fontSize: 17, fontWeight: "600" },
});
