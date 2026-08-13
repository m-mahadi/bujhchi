import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { PRICE_BOOK_STUDENT_V1 } from "@bujhchi/contracts";
import { Body, Button, Card, Chip, ErrorState, Loading, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { fetchMyPaperPacksResult, summarizePacks, type PaperPack } from "../lib/student/packs";
import { colors, fonts, spacing, type Tone } from "../theme/tokens";

function priceFor(papersPurchased: number): number | null {
  const entry = Object.values(PRICE_BOOK_STUDENT_V1).find(
    (e) => e.papers_total === papersPurchased,
  );
  return entry ? Math.round(entry.list_price_paisa / 100) : null;
}

function packState(pack: PaperPack, now = Date.now()): { label: string; tone: Tone } {
  if (Date.parse(pack.expires_at) <= now && pack.papers_remaining > 0) {
    return { label: "Expired", tone: "clay" };
  }
  if (pack.papers_remaining === 0) return { label: "Used up", tone: "ink" };
  if (pack.status !== "active") return { label: pack.status, tone: "ink" };
  return { label: `${pack.papers_remaining} left`, tone: "sage" };
}

export function HistoryScreen(_props: ScreenProps) {
  const nav = useNav();
  const [state, setState] = useState<
    | { phase: "loading" }
    | { phase: "error"; message: string }
    | { phase: "ready"; packs: PaperPack[] }
  >({ phase: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setState({ phase: "loading" });
    }
    const result = await fetchMyPaperPacksResult();
    setState(result.ok ? { phase: "ready", packs: result.data } : { phase: "error", message: result.message });
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Profile" title="Receipts & history" />
        <Loading />
      </Screen>
    );
  }

  if (state.phase === "error") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Profile" title="Receipts & history" />
        <ErrorState message={state.message} onRetry={() => void load()} />
      </Screen>
    );
  }

  const packs = state.packs;
  const summary = summarizePacks(packs);

  return (
    <Screen refreshing={refreshing} onRefresh={() => void load(true)}>
      <NavBar
        onBack={() => nav.goBack()}
        backLabel="Profile"
        title="Receipts & history"
        subtitle={
          summary.papersRemaining > 0
            ? `${summary.papersRemaining} paper${summary.papersRemaining === 1 ? "" : "s"} ready to use`
            : "Your paper pack purchases"
        }
      />
      <View style={styles.body}>
        {packs.length === 0 ? (
          <Card>
            <Serif style={styles.emptyTitle}>No purchases yet</Serif>
            <Body style={styles.emptyBody}>
              Paper packs you buy show up here with how many papers are left and when they expire.
            </Body>
            <Button title="See paper packs" full onPress={() => nav.navigate("Paywall")} />
          </Card>
        ) : (
          packs.map((pack) => {
            const price = priceFor(pack.papers_purchased);
            const state = packState(pack);
            return (
              <Card key={pack.id}>
                <View style={styles.row}>
                  <View style={styles.rowText}>
                    <Body style={styles.packTitle}>
                      Paper pack · {pack.papers_purchased} papers
                    </Body>
                    <Muted>
                      Bought {new Date(pack.purchased_at).toLocaleDateString()} · expires{" "}
                      {new Date(pack.expires_at).toLocaleDateString()}
                    </Muted>
                  </View>
                  <View style={styles.rowRight}>
                    {price != null ? <Text style={styles.price}>৳ {price}</Text> : null}
                    <Chip tone={state.tone}>{state.label}</Chip>
                  </View>
                </View>
              </Card>
            );
          })
        )}

        {packs.length > 0 ? (
          <Muted style={styles.fine}>
            Payment receipts are also emailed by SSLCOMMERZ when you pay.
          </Muted>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  rowText: { flex: 1, gap: spacing.xs },
  rowRight: { alignItems: "flex-end", gap: spacing.xs },
  packTitle: { color: colors.ink, fontWeight: "600", fontSize: 15 },
  price: { color: colors.ink, fontFamily: fonts.serif, fontSize: 16, fontWeight: "600" },
  emptyTitle: { fontSize: 17, fontWeight: "600" },
  emptyBody: { lineHeight: 21 },
  fine: { textAlign: "center", fontSize: 11 },
});
