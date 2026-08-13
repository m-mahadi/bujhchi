import { useCallback, useEffect, useState } from "react";
import { Alert, Linking, Pressable, Share, StyleSheet, Text, View } from "react-native";

import { PRICE_BOOK_STUDENT_V1 } from "@bujhchi/contracts";
import { Body, Button, Chip, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { createCheckoutSession, createPaperPackOrder } from "../lib/payments/orders";
import { fetchMyPaperPacksResult, summarizePacks } from "../lib/student/packs";
import { colors, fonts, radius, spacing } from "../theme/tokens";

type ProductType = "paper_pack_3" | "paper_pack_5" | "paper_pack_10";

const PACKS: { product: ProductType; popular: boolean }[] = [
  { product: "paper_pack_3", popular: false },
  { product: "paper_pack_5", popular: true },
  { product: "paper_pack_10", popular: false },
];

const taka = (paisa: number) => Math.round(paisa / 100);

export function PaywallScreen(_props: ScreenProps) {
  const nav = useNav();
  const [pick, setPick] = useState(1);
  const [buying, setBuying] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadBalance = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    const result = await fetchMyPaperPacksResult();
    if (result.ok) {
      setRemaining(summarizePacks(result.data).papersRemaining);
      setBalanceError(null);
    } else {
      setRemaining(null);
      setBalanceError(result.message);
    }
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadBalance();
  }, [loadBalance]);

  const chosen = PACKS[pick]!;
  const entry = PRICE_BOOK_STUDENT_V1[chosen.product];

  // Real checkout: pending order priced server-side, then the SSLCOMMERZ
  // gateway URL. 'self' opens it here; 'external' shares it with a parent.
  const startCheckout = async (payer: "self" | "external") => {
    const setBusy = payer === "self" ? setBuying : setSharing;
    setBusy(true);
    const order = await createPaperPackOrder(chosen.product, payer);
    if (!order.ok) {
      setBusy(false);
      Alert.alert("Couldn't start checkout", order.message);
      return;
    }
    const checkout = await createCheckoutSession(order.data.order_id);
    setBusy(false);
    if (!checkout.ok) {
      Alert.alert("Couldn't start checkout", checkout.message);
      return;
    }
    if (payer === "external") {
      void Share.share({
        message: `Please pay for my Bujhchi paper pack (${entry.papers_total} papers, Tk ${taka(entry.list_price_paisa)}): ${checkout.data.redirect_url}`,
      });
      return;
    }
    const opened = await Linking.openURL(checkout.data.redirect_url).then(
      () => true,
      () => false,
    );
    if (!opened) {
      Alert.alert("Couldn't open the payment page", "Try again, or use Send to a parent to pay.");
    }
  };

  return (
    <Screen refreshing={refreshing} onRefresh={() => void loadBalance(true)}>
      <NavBar onBack={() => nav.goBack()} backLabel="" />
      <View style={styles.body}>
        {balanceError ? (
          <View style={styles.balanceError}>
            <Body style={styles.balanceErrorText}>{balanceError}</Body>
            <Button title="Retry balance" kind="soft" size="sm" onPress={() => void loadBalance(true)} />
          </View>
        ) : remaining != null && remaining > 0 ? (
          <Chip tone="sage">{remaining} paper{remaining === 1 ? "" : "s"} left in your pack</Chip>
        ) : (
          <Chip tone="accent">Paper packs</Chip>
        )}
        <Serif style={styles.title}>Upload a paper. Get marked instantly.</Serif>
        <Body style={styles.lede}>One paper = one unlock. Once unlocked it&rsquo;s yours forever for revision.</Body>

        <View style={styles.packs}>
          {PACKS.map((p, i) => {
            const on = i === pick;
            const e = PRICE_BOOK_STUDENT_V1[p.product];
            return (
              <Pressable
                key={p.product}
                onPress={() => setPick(i)}
                style={[styles.pack, on ? styles.packOn : styles.packOff]}
              >
                {p.popular ? <Text style={styles.popular}>MOST POPULAR</Text> : null}
                <View style={styles.packRow}>
                  <View style={styles.gap2}>
                    <Text style={styles.packPapers}>{e.papers_total} papers</Text>
                    <Text style={styles.packPer}>
                      ৳ {Math.round(taka(e.list_price_paisa) / (e.papers_total ?? 1))} / paper
                    </Text>
                  </View>
                  <Text style={styles.packPrice}>৳ {taka(e.list_price_paisa)}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <Button
          title={`Buy ${entry.papers_total} papers · ৳ ${taka(entry.list_price_paisa)}`}
          full
          loading={buying}
          disabled={sharing}
          onPress={() => void startCheckout("self")}
        />
        <Button
          title="Send to a parent to pay"
          kind="ghost"
          full
          loading={sharing}
          disabled={buying}
          onPress={() => void startCheckout("external")}
        />

        <Muted style={styles.fine}>
          Payment opens in your browser (SSLCOMMERZ — cards, bKash, Nagad). Unused papers expire{" "}
          {entry.validity_days} days after purchase. Started papers are yours forever.
        </Muted>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, gap: spacing.lg },
  title: { fontSize: 24, fontWeight: "600", lineHeight: 30 },
  lede: { fontSize: 15, lineHeight: 23 },
  packs: { gap: spacing.md, marginTop: spacing.xs },
  pack: { borderRadius: radius.card, padding: spacing.lg, borderWidth: 1, backgroundColor: colors.surface },
  packOn: { borderColor: colors.accent, borderWidth: 1.5 },
  packOff: { borderColor: colors.hairline },
  popular: {
    position: "absolute",
    top: -8,
    left: 16,
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: colors.accent,
    color: colors.bg,
    borderRadius: radius.pill,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.8,
    overflow: "hidden",
  },
  packRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  gap2: { gap: spacing.xs },
  packPapers: { color: colors.ink, fontFamily: fonts.serif, fontSize: 22, fontWeight: "600" },
  packPer: { color: colors.ink3, fontFamily: fonts.mono, fontSize: 12 },
  packPrice: { color: colors.accent, fontFamily: fonts.serif, fontSize: 22, fontWeight: "600" },
  fine: { textAlign: "center", lineHeight: 20 },
  balanceError: {
    backgroundColor: colors.claySoft,
    borderColor: colors.clay,
    borderRadius: radius.row,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  balanceErrorText: { color: colors.ink, fontSize: 13 },
});
