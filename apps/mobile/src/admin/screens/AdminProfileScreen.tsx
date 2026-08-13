import { useEffect, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";

import { Card, GroupHeader, Initials, ListGroup, ListRow, Muted, NavBar, Screen, Serif } from "../../components/ui";
import { getCurrentUserEmail } from "../../lib/auth/session";
import { useAppActions } from "../../navigation/app-actions";
import { spacing } from "../../theme/tokens";

function nameFromEmail(email: string | null): string {
  if (!email) return "Admin";
  const local = email.split("@")[0] ?? "";
  const cleaned = local.replace(/[._-]+/g, " ").trim();
  if (!cleaned) return "Admin";
  return cleaned
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function AdminProfileScreen(_props: { params: Record<string, unknown> }) {
  const { logout } = useAppActions();
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    void getCurrentUserEmail().then(setEmail);
  }, []);

  const name = nameFromEmail(email);

  const confirmSignOut = () => {
    Alert.alert("Sign out?", "You will need to sign in again to see the admin workspace.", [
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
              <Muted>{email ?? "--"}</Muted>
            </View>
          </View>
        </Card>

        <View>
          <GroupHeader>Workspace</GroupHeader>
          <ListGroup>
            <ListRow label="Admin account" sub="Mobile operations enabled" chevron={false} />
            <ListRow label="Sign out" danger chevron={false} last onPress={confirmSignOut} />
          </ListGroup>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  profile: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  profileText: { flex: 1, gap: spacing.xs },
  name: { fontSize: 17, fontWeight: "600" },
});
