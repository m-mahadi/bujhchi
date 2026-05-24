# Bujhchi RLS Consultation Brief

Purpose: prepare detailed Supabase RLS design for Bujhchi from the existing design docs.

Read source design folder: D:\bujhchi\design

Core product:
- Bujhchi is an AI grading/progress platform for teachers and students.
- Teacher wedge first: teacher creates batches and assignments; students submit answers; AI grades; teacher sees class/student weak points.
- Student self-practice launches soon after: students upload their own question paper/mark scheme/answers and get feedback.

V1 roles:
- Teacher: owns batches, assignments, deliveries, teacher-funded submissions, teacher credits.
- Student: global identity, not owned by a teacher; can join multiple teacher batches; owns self-practice.
- Admin/platform operator: support/ops, payment support, limited operational visibility.
- Parent/guardian, teaching assistant, institution admin, multi-role account are deferred.

Important role rules:
- Teacher can see students enrolled in their own batches.
- Teacher can see teacher-assigned submissions/results for their own batches.
- Teacher cannot see student self-practice unless student explicitly shares it.
- Student can see their own data and assignments delivered to batches they are enrolled in.
- Student cannot see other students' submissions/results.
- Admin/support access should exist but be auditable and not become casual unrestricted product access.
- V1 does not support one auth identity acting as both teacher and student.

V1 / staged entities:
July 23 active teacher launch:
- teachers, students, admin_users
- batches, enrollments
- assignments, assignment_questions
- assignment_deliveries, batch_processing_runs
- submissions, submission_answers, answer_uploads, answer_upload_images, grade_results
- teacher_plan_periods, credit_lots, credit_transactions
- purchase_orders, payment_attempts, payment_webhook_events, fulfillments
- notifications, admin_audit_logs

August 15 student practice:
- paper_packs
- self_practice_sessions
- self_practice_answers
- practice_recommendations
- result_shares

Key domain invariants:
- Student is global; enrollment creates teacher-student relationship.
- Assignment content is separate from delivery.
- Delivery snapshots are frozen.
- Batch processing happens after deadline/classroom collection.
- Teacher tracking is derived from grading facts, not manually editable grades.
- Teacher billing: one teacher credit usually equals one logical answer upload graded.
- Student self-practice is private by default; result sharing is explicit and revocable.
- Payment fulfillment and credit mutation must be service-role / backend only.

Critical state machines:
Submission states include: not_started, in_progress, submitted, reopened, auto_submitted_at_deadline, locked_for_processing, results_ready, missed_not_submitted.
- Students can upload/replace before deadline depending state.
- No post-deadline student retry in assignment V1.
- Processing locks submissions.
- Batch processing jobs grade and create grade results.

Payment states:
- Purchase orders/payment attempts/fulfillments driven by backend/webhooks.
- Do not trust client payment success pages.
- Fulfillment must be idempotent.
- Credit spending must be transactional/backend-owned.

Schema notes:
- Supabase/Postgres; Supabase Auth owns auth.users.
- Supabase Storage for blobs; DB stores storage_path.
- UUID PKs.
- RLS enabled on every user-facing table.
- Money in paisa.
- JSONB for grading/snapshots/provider payloads.
- Explicit status fields.
- For high-read RLS paths, denormalized owner IDs are allowed.
- Tables already include denormalized teacher_id/student_id in many places for RLS/perf.

Existing RLS summary says use SECURITY DEFINER helpers:
- current_teacher_id()
- current_student_id()
- is_admin()

Existing RLS matrix idea:
- teachers: teacher own row; admin read/support.
- students: own row; teacher read enrolled students; admin support.
- batches: teacher own; student read if enrolled.
- enrollments: teacher own batch rows; student own rows/request insert.
- assignments: teacher own.
- assignment_questions: teacher own via assignment; student read if delivered to enrolled batch.
- assignment_deliveries: teacher own; student read if enrolled + published.
- batch_processing_runs: teacher read own; admin/support/retry.
- submissions/submission_answers/answer_uploads/images/grade_results: student own; teacher read via batch/delivery; admin support.
- payments/credits: beneficiary own read; mutation backend/service only.
- self-practice: student own; teacher read only via active result_share.
- notifications: own.
- admin logs: admin only.

Service-role-only operations:
- payment webhook insertion/processing
- fulfillment jobs
- batch-processing jobs
- credit spending transactions
- admin manual grants/support mutations

Question for critique:
We need detailed Supabase RLS design next. What are the highest-risk access-control decisions to settle with the founder before writing policies? What pitfalls should we avoid? What schema changes or denormalized columns/indexes are needed before policy SQL?
