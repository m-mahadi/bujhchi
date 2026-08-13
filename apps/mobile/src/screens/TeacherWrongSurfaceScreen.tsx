import { StyleSheet } from "react-native";

import { Body, Button, Screen, Serif } from "../components/ui";
import { teacherWrongSurfaceMessage } from "../lib/auth/errors";
import { spacing } from "../theme/tokens";

type TeacherWrongSurfaceScreenProps = {
  onLogout: () => Promise<void>;
};

export function TeacherWrongSurfaceScreen({ onLogout }: TeacherWrongSurfaceScreenProps) {
  return (
    <Screen contentStyle={styles.content}>
      <Serif style={styles.brand}>Bujhchi</Serif>
      <Serif style={styles.title}>Teacher account</Serif>
      <Body style={styles.subtitle}>{teacherWrongSurfaceMessage()}</Body>
      <Button title="Sign out" kind="ghost" full onPress={() => void onLogout()} style={styles.cta} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.xxl, paddingTop: 56, gap: spacing.lg },
  brand: { fontSize: 18, fontWeight: "600" },
  title: { fontSize: 28, fontWeight: "600" },
  subtitle: { fontSize: 15, lineHeight: 22 },
  cta: { marginTop: spacing.lg },
});
