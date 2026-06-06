import { StyleSheet, Text, View } from "react-native";

import { Body, Chip, ListGroup, Muted, NavBar, Screen } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import { PREVIEW_NOTIFICATIONS } from "../lib/preview/fixtures";
import { colors, radius, spacing, toneFg, toneSoft } from "../theme/tokens";

export function NotificationsScreen(_props: ScreenProps) {
  const nav = useNav();
  const unread = PREVIEW_NOTIFICATIONS.filter((n) => n.unread).length;

  return (
    <Screen>
      <NavBar title="Notifications" subtitle={`${unread} unread · sample`} onBack={() => nav.goBack()} backLabel="Home" />
      <View style={styles.body}>
        <Chip tone="ink">Sample</Chip>
        <ListGroup>
          {PREVIEW_NOTIFICATIONS.map((n, i) => (
            <View key={i} style={[styles.row, i < PREVIEW_NOTIFICATIONS.length - 1 && styles.rowBorder]}>
              <View style={[styles.glyph, { backgroundColor: toneSoft[n.tone] }]}>
                <Text style={{ color: toneFg[n.tone], fontSize: 16 }}>{n.glyph}</Text>
              </View>
              <View style={styles.text}>
                <View style={styles.titleRow}>
                  <Body style={[styles.title, n.unread && styles.titleUnread]}>{n.title}</Body>
                  {n.unread ? <View style={styles.unreadDot} /> : null}
                </View>
                <Muted>{n.sub}</Muted>
              </View>
              <Muted>{n.when}</Muted>
            </View>
          ))}
        </ListGroup>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.md },
  row: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start", padding: spacing.lg },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  glyph: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: 3 },
  titleRow: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  title: { color: colors.ink2, fontSize: 14 },
  titleUnread: { color: colors.ink, fontWeight: "600" },
  unreadDot: { width: 6, height: 6, borderRadius: radius.pill, backgroundColor: colors.accent },
});
