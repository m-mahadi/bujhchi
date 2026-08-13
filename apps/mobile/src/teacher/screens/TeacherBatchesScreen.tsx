import { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, Text, TextInput, View } from "react-native";

import { Body, Button, Card, ErrorState, GroupHeader, ListGroup, ListRow, Loading, Muted, NavBar, Screen, Serif } from "../../components/ui";
import { createTeacherBatch, fetchTeacherHome, type TeacherHomeResponse } from "../../lib/teacher/dashboard";
import { colors, radius, spacing } from "../../theme/tokens";
import { useTeacherNav } from "../TeacherNavigator";

type LoadState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: TeacherHomeResponse };

export function TeacherBatchesScreen(_props: { params: Record<string, unknown> }) {
  const nav = useTeacherNav();
  const [state, setState] = useState<LoadState>({ phase: "loading" });
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setState({ phase: "loading" });
    }
    const result = await fetchTeacherHome();
    setState(result.ok ? { phase: "ready", data: result.data } : { phase: "error", message: result.message });
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setName("");
    setSubject("");
    setDescription("");
    setShowForm(false);
  };

  const onCreate = async () => {
    const trimmedName = name.trim();
    const trimmedSubject = subject.trim();
    if (!trimmedName || !trimmedSubject) {
      Alert.alert("Missing fields", "Enter a batch name and subject.");
      return;
    }
    setCreating(true);
    const result = await createTeacherBatch({
      name: trimmedName,
      subject: trimmedSubject,
      description: description.trim() || undefined,
    });
    setCreating(false);
    if (!result.ok) {
      Alert.alert("Could not create batch", result.message);
      return;
    }
    Alert.alert("Batch created", `Join code: ${result.data.join_code}`);
    resetForm();
    await load();
    nav.navigate("TeacherBatchDetail", { batchId: result.data.batch_id });
  };

  if (state.phase === "loading") {
    return (
      <Screen scroll={false}>
        <NavBar title="Batches" />
        <Loading />
      </Screen>
    );
  }

  if (state.phase === "error") {
    return (
      <Screen scroll={false}>
        <NavBar title="Batches" />
        <ErrorState message={state.message} onRetry={() => void load()} />
      </Screen>
    );
  }

  const batches = state.data.batches;

  return (
    <Screen refreshing={refreshing} onRefresh={() => void load(true)} keyboardAvoiding>
      <NavBar title="Batches" subtitle="Classes, join codes, and reports" />
      <View style={styles.body}>
        {showForm ? (
          <Card>
            <Serif style={styles.formTitle}>Create a class</Serif>
            <Body style={styles.formHint}>Give your class a name and subject. Students join with the code you'll get.</Body>
            <View style={styles.field}>
              <Text style={styles.label}>Name</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                editable={!creating}
                placeholder="e.g. Year 11 Physics"
                placeholderTextColor={colors.ink4}
                returnKeyType="next"
                autoFocus
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Subject</Text>
              <TextInput
                style={styles.input}
                value={subject}
                onChangeText={setSubject}
                editable={!creating}
                placeholder="e.g. Physics"
                placeholderTextColor={colors.ink4}
                returnKeyType="next"
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Description (optional)</Text>
              <TextInput
                style={styles.input}
                value={description}
                onChangeText={setDescription}
                editable={!creating}
                placeholder="e.g. Mr. Rahman, Section A"
                placeholderTextColor={colors.ink4}
                returnKeyType="done"
              />
            </View>
            <Button title="Create batch" full loading={creating} disabled={!name.trim() || !subject.trim()} onPress={() => void onCreate()} />
            <Button title="Cancel" kind="ghost" full disabled={creating} onPress={resetForm} />
          </Card>
        ) : (
          <Button title="Create batch" full onPress={() => setShowForm(true)} />
        )}

        {batches.length === 0 ? (
          showForm ? null : (
            <Card>
              <Serif style={styles.title}>No batches yet</Serif>
              <Muted>Create your first class above. Students will join with a 10-character code.</Muted>
            </Card>
          )
        ) : (
          <View>
            <GroupHeader>{batches.length} active</GroupHeader>
            <ListGroup>
              {batches.map((batch, index) => (
                <ListRow
                  key={batch.id}
                  label={batch.name}
                  sub={`${batch.subject} · ${batch.active_enrollment_count} students · code ${batch.join_code}`}
                  last={index === batches.length - 1}
                  onPress={() => nav.navigate("TeacherBatchDetail", { batchId: batch.id })}
                />
              ))}
            </ListGroup>
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  title: { fontSize: 18, fontWeight: "600" },
  formTitle: { fontSize: 18, fontWeight: "600" },
  formHint: { marginBottom: spacing.xs },
  field: { gap: spacing.xs },
  label: { color: colors.ink3, fontSize: 12, fontWeight: "600", letterSpacing: 1, textTransform: "uppercase" },
  input: {
    backgroundColor: colors.surface2,
    borderColor: colors.hairline,
    borderRadius: radius.row,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 15,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
