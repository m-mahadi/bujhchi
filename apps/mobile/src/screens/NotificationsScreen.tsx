import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Body, Card, ErrorState, Loading, Muted, NavBar, Screen, Serif } from "../components/ui";
import { useNav, type ScreenProps } from "../navigation/Navigator";
import {
  fetchMyNotificationsResult,
  markAllNotificationsRead,
  type StudentNotification,
} from "../lib/student/notifications";
import { colors, radius, spacing } from "../theme/tokens";

function whenLabel(iso: string): string {
  const mins = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function NotificationsScreen(_props: ScreenProps) {
  const nav = useNav();
  const [state, setState] = useState<
    | { phase: "loading" }
    | { phase: "error"; message: string }
    | { phase: "ready"; rows: StudentNotification[] }
  >({ phase: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setState({ phase: "loading" });
    }
    const result = await fetchMyNotificationsResult();
    if (result.ok) {
      const notifications = result.data;
      // Snapshot read state for the unread styling, THEN mark everything read.
      setState({ phase: "ready", rows: notifications });
      if (notifications.some((n) => n.read_at == null)) {
        void markAllNotificationsRead();
      }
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
        <NavBar onBack={() => nav.goBack()} backLabel="Back" title="Notifications" />
        <Loading />
      </Screen>
    );
  }

  if (state.phase === "error") {
    return (
      <Screen scroll={false}>
        <NavBar onBack={() => nav.goBack()} backLabel="Back" title="Notifications" />
        <ErrorState message={state.message} onRetry={() => void load()} />
      </Screen>
    );
  }

  const rows = state.rows;

  return (
    <Screen refreshing={refreshing} onRefresh={() => void load(true)}>
      <NavBar onBack={() => nav.goBack()} backLabel="Back" title="Notifications" />
      <View style={styles.body}>
        {rows.length === 0 ? (
          <Card>
            <Serif style={styles.emptyTitle}>Nothing here yet</Serif>
            <Body style={styles.emptyBody}>
              You&rsquo;ll hear from us when feedback is ready or your teacher posts an assignment.
            </Body>
          </Card>
        ) : (
          <Card>
            {rows.map((n, i) => {
              const deliveryId =
                (n.entity_type === "delivery" || n.entity_type === "assignment_delivery") && n.entity_id
                  ? n.entity_id
                  : null;
              const opensFeedback = /feedback|result/.test(n.type.toLowerCase());
              return (
                <Pressable
                  key={n.id}
                  accessibilityRole="button"
                  disabled={!deliveryId}
                  onPress={() => {
                    if (deliveryId) {
                      nav.navigate(opensFeedback ? "Feedback" : "AssignmentDetail", { deliveryId });
                    }
                  }}
                  style={[styles.row, i < rows.length - 1 && styles.rowBorder]}
                >
                  <View style={[styles.dot, n.read_at == null && styles.dotUnread]} />
                  <View style={styles.rowText}>
                    <Text style={[styles.title, n.read_at == null && styles.titleUnread]}>
                      {n.title}
                    </Text>
                    {n.body ? <Muted style={styles.bodyText}>{n.body}</Muted> : null}
                    <Muted style={styles.when}>{whenLabel(n.created_at)}</Muted>
                  </View>
                </Pressable>
              );
            })}
          </Card>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.md },
  emptyTitle: { fontSize: 17, fontWeight: "600" },
  emptyBody: { lineHeight: 21 },
  row: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.md },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  dot: { width: 8, height: 8, borderRadius: radius.sm, backgroundColor: "transparent", marginTop: 6 },
  dotUnread: { backgroundColor: colors.accent },
  rowText: { flex: 1, gap: spacing.xs },
  title: { color: colors.ink2, fontSize: 15, fontWeight: "500" },
  titleUnread: { color: colors.ink, fontWeight: "600" },
  bodyText: { lineHeight: 20 },
  when: { fontSize: 11 },
});
