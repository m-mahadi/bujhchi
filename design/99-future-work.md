# Bujhchi — Future Work / Deferred Ideas

## Purpose

This note stores good ideas that are intentionally **not part of V1**.

The goal is to keep the V1 design focused without losing promising future directions.

## Product features deferred from V1

### Targeted recommended practice

August 2026 student-practice launch recommended practice remains **full-paper only**.

Future direction:

- teacher sees a weak point in Class Diagnosis;
- teacher recommends targeted practice to specific students;
- students pay using a future extension of the paper-pack model, such as a renamed **Practice Pack** balance if real usage proves the need;
- teacher sees completion only by default;
- student report remains private unless explicitly shared with that teacher;
- shared reports remain separate from teacher analytics.

Potential future pricing direction:

- rename student packs from **Paper Packs** to **Practice Packs**;
- one practice unit may later unlock either:
  - one full paper;
  - or one targeted practice set.

Deferred because targeted practice requires a content source decision:

- teacher-uploaded materials;
- a Bujhchi question bank;
- or Bujhchi-generated original questions and mark schemes.

V1 should not accidentally become a question-bank or generated-content product before the teacher-assignment loop is proven.

### Follow-up assignment from insight

Future direction:

- teacher sees a weak point in Class Diagnosis;
- Bujhchi offers to create a follow-up assignment from that weak point;
- teacher pays normal assignment credits;
- results feed teacher analytics.

This is strategically attractive because it turns diagnosis into more teacher-paid usage, but it is not required for launch.

### Rich interactive teacher onboarding

Preferred future direction:

- simulated class;
- fake students;
- fake assignment;
- time jump;
- grading complete;
- insight screen reveal;
- longitudinal tracking preview.

V1 may use a lighter explainer / walkthrough if the full simulation would delay launch.

### Parent / guardian role

Future direction:

- parent account;
- guardian link to student;
- student-approved guardian access;
- multi-child management;
- parent progress view;
- parent purchase management.

V1 supports payer ≠ user for student purchases without creating a parent role.

### Broader admin-granted self-practice policy

V1 support rules for `self_practice_sessions.funding_type = 'admin_granted'` are defined in `04-business-model-and-credits.md`: admin/support only, audited, excluded from clean paid metrics, and not counted against the one-lifetime trial.

Future work is broader product policy if this becomes more than rare support/founder use:

- whether teachers can sponsor grants;
- whether promotional campaigns can grant practice at scale;
- whether student history needs richer labels for grant source;
- how admin-granted usage should appear in long-term retention and LTV analysis.

### Mock exam workflows

Future direction:

- higher-stakes mock checking;
- bulk scanning;
- student-side or teacher-side scanning decisions;
- stronger review / override model;
- possible AI-assistant-for-grading workflow rather than fully automatic release.

Deferred because assignments are the cleaner launch wedge.

### Teacher / co-teacher / helper workflows

Future directions:

- co-teacher access;
- ownership transfer;
- substitute teacher;
- delegated upload helper;
- coaching-center staff workflows.

Deferred because V1 buyer and operator is the individual teacher.

### Deeper analytics and reports

Future direction:

- rich longitudinal charts;
- exportable PDFs;
- parent-ready reports;
- predicted grades;
- topic mastery dashboards;
- class-vs-class comparisons;
- reteaching plans.

V1 should preserve raw grading facts but ship only the minimum useful tracking surfaces.

### Generated original assignments and mark schemes

Future direction:

- teacher asks for a topic;
- Bujhchi generates original exam-style questions;
- Bujhchi generates corresponding mark scheme;
- less dependence on uploaded past-paper material.

Deferred because V1 relies on teacher/student-supplied QP/MS and should first prove grading + tracking.

### Full visual design system

Future direction:

- polish the “quiet academic intelligence” visual language;
- teacher side light / analytical;
- student side darker / focused;
- high-minimalism interface;
- refined motion and receipt interactions.

Current direction is parked in `08-visual-direction-notes.md`.
