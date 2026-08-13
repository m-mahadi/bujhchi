import { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";

import { Card, GroupHeader, Initials, ListGroup, ListRow, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { useAppActions } from "../navigation/app-actions";
import { getCurrentUserEmail } from "../lib/auth/session";
import { batchStatusLabel, fetchMyBatches, type StudentBatchSummary } from "../lib/student/batches";
import { fetchMyPaperPacksResult, summarizePacks, type PackSummary } from "../lib/student/packs";
import { colors, fonts, spacing } from "../theme/tokens";

function nameFromEmail(email: string | null): string {
  if (!email) return "Student";
  const local = email.split("@")[0] ?? "";
  const cleaned = local.replace(/[._-]+/g, " ").trim();
  if (!cleaned) return "Student";
  return cleaned
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function ProfileScreen(_props: ScreenProps) {
  const nav = useNav();
  const { logout } = useAppActions();
  const [email, setEmail] = useState<string | null>(null);
  const [batches, setBatches] = useState<StudentBatchSummary[] | null>(null);
  const [packs, setPacks] = useState<PackSummary | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [packError, setPackError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    const [emailResult, batchesResult, packsResult] = await Promise.all([
      getCurrentUserEmail(),
      fetchMyBatches(),
      fetchMyPaperPacksResult(),
    ]);
    setEmail(emailResult);
    if (batchesResult.ok) {
      setBatches(batchesResult.data);
      setBatchError(null);
    } else {
      setBatches(null);
      setBatchError(batchesResult.message);
    }
    if (packsResult.ok) {
      setPacks(summarizePacks(packsResult.data));
      setPackError(null);
    } else {
      setPacks(null);
      setPackError(packsResult.message);
    }
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const name = nameFromEmail(email);

  const confirmSignOut = () => {
    Alert.alert("Sign out?", "You'll need to sign in again to see your assignments.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void logout() },
    ]);
  };

  return (
    <Screen refreshing={refreshing} onRefresh={() => void load(true)}>
      <NavBar title="Profile" />
      <View style={styles.body}>
        <Card>
          <View style={styles.profile}>
            <Initials name={name} size={52} />
            <View style={styles.profileText}>
              <Serif style={styles.name}>{name}</Serif>
              <Muted>{email ?? "—"}</Muted>
            </View>
          </View>
        </Card>

        <View>
          <GroupHeader>Practice & pack</GroupHeader>
          <ListGroup>
            <ListRow
              label="My paper pack"
              sub={
                packError
                  ? packError
                  : packs == null
                  ? "Loading…"
                  : packs.papersRemaining > 0
                    ? `${packs.papersRemaining} paper${packs.papersRemaining === 1 ? "" : "s"} left${packs.nextExpiry ? ` · expires ${new Date(packs.nextExpiry).toLocaleDateString()}` : ""}`
                    : "No papers left — buy a pack to practice"
              }
              trailing={
                packs != null && !packError ? <Muted style={styles.count}>{packs.papersRemaining}</Muted> : undefined
              }
              onPress={() => (packError ? void load(true) : nav.navigate("Paywall"))}
            />
            <ListRow label="Buy more papers" onPress={() => nav.navigate("Paywall")} />
            <ListRow label="Receipts & history" last onPress={() => nav.navigate("History")} />
          </ListGroup>
        </View>

        <View>
          <GroupHeader>Batches</GroupHeader>
          <ListGroup>
            {batchError ? (
              <ListRow label="Couldn't load batches" sub={batchError} chevron={false} onPress={() => void load(true)} />
            ) : batches && batches.length > 0
              ? batches.map((b) => (
                  <ListRow
                    key={b.enrollment_id}
                    leading={<Initials name={b.teacher_name || b.batch_name} size={36} />}
                    label={`${b.batch_name} · ${b.subject}`}
                    sub={`${b.teacher_name || "Teacher"} · ${batchStatusLabel(b.status)}`}
                    chevron={false}
                  />
                ))
              : batches !== null
                ? <ListRow label="No batches yet" sub="Join your teacher's batch with a code" chevron={false} />
                : null}
            <ListRow label="Join another batch" chevron last onPress={() => nav.navigate("JoinBatch")} />
          </ListGroup>
        </View>

        <View>
          <GroupHeader>Account</GroupHeader>
          <ListGroup>
            <ListRow label="Notifications" onPress={() => nav.navigate("Notifications")} />
            <ListRow label="Change password" onPress={() => nav.navigate("ChangePassword")} last />
          </ListGroup>
        </View>

        <ListGroup>
          <ListRow label="Sign out" danger chevron={false} last onPress={confirmSignOut} />
        </ListGroup>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  profile: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  profileText: { flex: 1, gap: spacing.xs },
  name: { fontSize: 17, fontWeight: "600" },
  count: { color: colors.accent, fontFamily: fonts.serif, fontSize: 16 },
});
