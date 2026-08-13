export type RubricScoringMethod = "positive" | "negative";

export interface RecomputeRubricMarksInput {
  applied_item_points: number[];
  scoring_method: RubricScoringMethod;
  max_marks: number;
  score_ceiling: boolean;
  score_floor: boolean;
  point_adjustment: number;
}

export function recomputeRubricMarks(input: RecomputeRubricMarksInput): number {
  const itemTotal = input.applied_item_points.reduce((total, points) => total + points, 0);
  let score = (input.scoring_method === "positive" ? 0 : input.max_marks) + itemTotal + input.point_adjustment;
  if (input.score_ceiling) score = Math.min(score, input.max_marks);
  if (input.score_floor) score = Math.max(score, 0);
  return score;
}
