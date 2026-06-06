import { useEffect, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";

import { Card, GroupHeader, Initials, ListGroup, ListRow, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { useAppActions } from "../navigation/app-actions";
import { getCurrentUserEmail } from "../lib/auth/session";
import { batchStatusLabel, fetchMyBatches, type StudentBatchSummary } from "../lib/student/batches";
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

  useEffect(() => {
    void getCurrentUserEmail().then(setEmail);
    void fetchMyBatches().then((result) => {
      setBatches(result.ok ? result.data : []);
    });
  }, []);

  const name = nameFromEmail(email);

  const confirmSignOut = () => {
    Alert.alert("Sign out?", "You'll need to sign in again to see your assignments.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void logout() },
    ]);
  };

  return (
    <Screen>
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
          <GroupHeader action="Sample">Practice & pack</GroupHeader>
          <ListGroup>
            <ListRow label="My paper pack" sub="4 papers · expires 19 Jun" trailing={<Muted style={styles.count}>4</Muted>} onPress={() => nav.navigate("Paywall")} />
            <ListRow label="Buy more papers" onPress={() => nav.navigate("Paywall")} />
            <ListRow label="Receipts & history" last onPress={() => nav.switchTab("library")} />
          </ListGroup>
        </View>

        <View>
          <GroupHeader>Batches</GroupHeader>
          <ListGroup>
            {batches && batches.length > 0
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
            <ListRow label="Notifications" sub="In-app" onPress={() => nav.navigate("Notifications")} />
            <ListRow label="Change password" sub="On the web app" onPress={() => {}} last />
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
  profileText: { flex: 1, gap: 2 },
  name: { fontSize: 17, fontWeight: "600" },
  count: { color: colors.accent, fontFamily: fonts.serif, fontSize: 14 },
});
