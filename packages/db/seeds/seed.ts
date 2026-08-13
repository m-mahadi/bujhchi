import {
  seedAssignment,
  seedBatch,
  seedDelivery,
  seedEnrollment,
  seedStudent,
  seedSubmission,
  seedTeacher,
  seedTeacherPlanPeriod,
} from "./helpers";

async function main(): Promise<void> {
  const { teacher } = await seedTeacher();
  const plan = await seedTeacherPlanPeriod(teacher.id);
  const batch = await seedBatch(teacher.id);
  const assignment = await seedAssignment(teacher.id);
  const delivery = await seedDelivery(assignment.id, batch.id);

  const submissions = [];

  for (let index = 0; index < 3; index += 1) {
    const { student } = await seedStudent();
    await seedEnrollment(batch.id, student.id);
    const submission = await seedSubmission(delivery.id, student.id);
    submissions.push({ student_id: student.id, submission_id: submission.id });
  }

  console.log(
    JSON.stringify(
      {
        teacher_id: teacher.id,
        teacher_plan_period_id: plan.id,
        batch_id: batch.id,
        join_code: batch.join_code,
        assignment_id: assignment.id,
        delivery_id: delivery.id,
        submissions,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
