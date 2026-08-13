export type McqChoice = "A" | "B" | "C" | "D" | "E";
export type McqKeyItem = { item_number: number; correct_choice: McqChoice; points: number };
export type McqResponse = { item_number: number; selected_choice: McqChoice | null };

export function scoreMcq(key: McqKeyItem[], responses: McqResponse[]) {
  const selected = new Map(responses.map((response) => [response.item_number, response.selected_choice]));
  const items = key.map((item) => {
    const selectedChoice = selected.get(item.item_number) ?? null;
    const correct = selectedChoice === item.correct_choice;
    return { ...item, selected_choice: selectedChoice, correct, awarded: correct ? item.points : 0 };
  });
  return { awarded_marks: items.reduce((sum, item) => sum + item.awarded, 0), max_marks: key.reduce((sum, item) => sum + item.points, 0), items };
}
