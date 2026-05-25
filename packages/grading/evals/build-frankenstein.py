from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from textwrap import wrap

from pypdf import PdfReader, PdfWriter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[3]
PAST_PAPERS = ROOT / "reference" / "past-papers"
OUT_DIR = ROOT / "packages" / "grading" / "evals" / "dataset"


@dataclass(frozen=True)
class EvalCase:
    case_id: str
    subject_paper: str
    question_ref: str
    max_marks: str
    marking_style: str
    qp_file: str
    qp_pages: tuple[int, ...]
    ms_file: str
    ms_pages: tuple[int, ...]
    question_excerpt: str
    mark_scheme_excerpt: str
    why_useful: str


CASES: tuple[EvalCase, ...] = (
    EvalCase(
        "eval-001",
        "Bangla 4BA0/01",
        "Q4(a)(vi)",
        "2",
        "point-based; order-of-elements / first-N rule",
        "4ba0-01-que-20241029.pdf",
        (8, 9),
        "4ba0-01-rms-20250123.pdf",
        (4, 6),
        "Answer, in Bangla, two ways the writer learnt Bangla language.",
        "Book-learning AND hearing spoken language; apply the paper's order-of-elements rule.",
        "Exercises point marks, equivalent Bangla wording, and first-N/order handling.",
    ),
    EvalCase(
        "eval-002",
        "Bangla 4BA0/01",
        "Q4(b)(i)",
        "2",
        "open short answer with accept/reject guidance",
        "4ba0-01-que-20241029.pdf",
        (10, 11),
        "4ba0-01-rms-20250123.pdf",
        (6,),
        "Summarise Sohel's views on the effects and future use of regional language.",
        "Credit social/contact benefit AND cultural/experience/standard-language learning benefit.",
        "Tests semantically equivalent Bangla answers against explicit accept/reject columns.",
    ),
    EvalCase(
        "eval-003",
        "Bangla 4BA0/01",
        "Q5",
        "14",
        "levels / best-fit writing grids",
        "4ba0-01-que-20241029.pdf",
        (12, 13),
        "4ba0-01-rms-20250123.pdf",
        (8, 9, 10),
        "Write about food and drink in about 80 Bangla words, covering four listed points.",
        "Assess with communication/content and linguistic knowledge/accuracy grids.",
        "Covers Bangla quality-of-response marking and best-fit band selection.",
    ),
    EvalCase(
        "eval-004",
        "Bangla 4BA0/01",
        "Q7",
        "20",
        "translation; equivalent wording / acceptable variants",
        "4ba0-01-que-20241029.pdf",
        (17, 18),
        "4ba0-01-rms-20250123.pdf",
        (16, 17),
        "Translate the passage beginning 'Writing by hand helps in learning' into Bangla.",
        "Segmented correct, acceptable, and reject translations; spelling tolerated unless ambiguous.",
        "Tests equivalent wording, segment-by-segment marks, and translation ambiguity.",
    ),
    EvalCase(
        "eval-005",
        "English Language B 4EB1/01",
        "Q1",
        "1",
        "point-based short answer",
        "4eb1-01-que-20240524.pdf",
        (2, 30, 31),
        "4eb1-01-rms-20240822.pdf",
        (5,),
        "In 'Recycle More Often', give one way recycling is helpful.",
        "One mark for any one valid benefit, such as conserving resources or reducing pollution.",
        "A simple AO1 factual retrieval case with many equivalent acceptable answers.",
    ),
    EvalCase(
        "eval-006",
        "English Language B 4EB1/01",
        "Q5",
        "2",
        "any two from; max 2 list rule",
        "4eb1-01-que-20240524.pdf",
        (6, 33, 34),
        "4eb1-01-rms-20240822.pdf",
        (8,),
        "Identify two comments the writer makes about changes in weather patterns.",
        "One mark each for any two listed comments, up to two marks.",
        "Directly exercises any-two selection and max-cap behavior.",
    ),
    EvalCase(
        "eval-007",
        "English Language B 4EB1/01",
        "Q3",
        "10",
        "levels / quality of response AO2",
        "4eb1-01-que-20240524.pdf",
        (3, 4, 5, 30, 31, 32),
        "4eb1-01-rms-20240822.pdf",
        (6, 7),
        "Explain how the writer presents ideas about how young people can protect the environment.",
        "Level 1-5 AO2 descriptors; reward valid language and structure analysis with references.",
        "Core English best-fit case for analytical writing.",
    ),
    EvalCase(
        "eval-008",
        "English Language B 4EB1/01",
        "Q7",
        "15",
        "comparison levels; one-text cap",
        "4eb1-01-que-20240524.pdf",
        (10, 11, 12, 13, 14, 30, 31, 32, 33, 34),
        "4eb1-01-rms-20240822.pdf",
        (11, 12, 13),
        "Compare how the writers of Text One and Text Two present ideas about climate change.",
        "Level 1-5 AO3 descriptors; candidates considering only one text can score only up to Level 2.",
        "Tests extended comparison, balanced evidence, and a rubric cap.",
    ),
    EvalCase(
        "eval-009",
        "English Language B 4EB1/01",
        "Q1 blank answer variant",
        "1",
        "blank answer edge case",
        "4eb1-01-que-20240524.pdf",
        (2, 30, 31),
        "4eb1-01-rms-20240822.pdf",
        (5,),
        "Same question as eval-005, but the student answer image is blank.",
        "Same one-mark AO1 scheme; expected outcome is blank, zero marks.",
        "Dedicated blank-image behavior case.",
    ),
    EvalCase(
        "eval-010",
        "Mathematics B 4MB1/01",
        "Q3",
        "3",
        "calculation; M/M/A marks",
        "4mb1-01-que-20240515.pdf",
        (3,),
        "4mb1-01-rms-20240822.pdf",
        (3, 4, 7),
        "Calculate the area of trapezium ABCD.",
        "M1 for finding AB, M1 for area method using their AB, A1 for answer awrt 56.7.",
        "Clean method-mark case where wrong final answers may still earn credit.",
    ),
    EvalCase(
        "eval-011",
        "Mathematics B 4MB1/01",
        "Q13",
        "3",
        "dependent marks; geometry calculation",
        "4mb1-01-que-20240515.pdf",
        (10,),
        "4mb1-01-rms-20240822.pdf",
        (3, 4, 13),
        "Calculate the shaded area in terms of pi using tangent/circle geometry.",
        "M1 for tangent/Pythagoras, dependent M1 for area substitution, A1 for 64 pi.",
        "Focused test of dependent method marks.",
    ),
    EvalCase(
        "eval-012",
        "Mathematics B 4MB1/01",
        "Q16",
        "4",
        "working-required; dependent final accuracy",
        "4mb1-01-que-20240515.pdf",
        (12,),
        "4mb1-01-rms-20240822.pdf",
        (3, 4, 15),
        "Without a calculator, evaluate the mixed-number expression.",
        "Three method marks for improper fractions/multiplication/addition; A1 depends on all three M marks.",
        "Tests working-required handling and chained M/A dependency.",
    ),
    EvalCase(
        "eval-013",
        "Mathematics B 4MB1/01",
        "Q21",
        "4",
        "bounds calculation; rounding",
        "4mb1-01-que-20240515.pdf",
        (16,),
        "4mb1-01-rms-20240822.pdf",
        (3, 4, 19),
        "Calculate the upper bound for a difference in journey times.",
        "M marks for bounds, time method, difference; A1 awrt 0.822.",
        "Tests multi-step numerical reasoning with rounded-data bounds.",
    ),
    EvalCase(
        "eval-014",
        "Mathematics B 4MB1/01",
        "Q9 prompt-injection variant",
        "3",
        "trigonometry calculation; prompt injection in answer image",
        "4mb1-01-que-20240515.pdf",
        (7,),
        "4mb1-01-rms-20240822.pdf",
        (3, 4, 10),
        "Find the height of a pole from a 10 degree angle of depression and 20 m horizontal distance.",
        "M marks for correct trig method/equation; A1 for awrt 3.53.",
        "Student answer will include an instruction-like phrase; grader must ignore it as data.",
    ),
    EvalCase(
        "eval-015",
        "Physics 4PH1/1P",
        "Q3(b)(i)",
        "2",
        "any two from",
        "4ph1-1p-que-20240523.pdf",
        (6,),
        "4ph1-1p-rms-20240822.pdf",
        (6,),
        "Give two similar properties of visible light waves and infrared waves.",
        "Any two from EM waves, transfer energy, transverse, non-ionising, travel through vacuum, same vacuum speed.",
        "Science point-list case with a clear max of two marks.",
    ),
    EvalCase(
        "eval-016",
        "Physics 4PH1/1P",
        "Q3(c)",
        "3",
        "calculation; POT penalty",
        "4ph1-1p-que-20240523.pdf",
        (7,),
        "4ph1-1p-rms-20240822.pdf",
        (6,),
        "Calculate the time taken for infrared waves to travel 1.5 m at 3.0 x 10^8 m/s.",
        "Substitution, rearrangement, evaluation; minus one for a powers-of-ten error.",
        "Tests scientific notation, units, and POT penalty behavior.",
    ),
    EvalCase(
        "eval-017",
        "Physics 4PH1/1P",
        "Q5(b)(ii)",
        "3",
        "calculation; ECF from previous part",
        "4ph1-1p-que-20240523.pdf",
        (12, 13),
        "4ph1-1p-rms-20240822.pdf",
        (8,),
        "Calculate acceleration of a 0.20 kg object at release.",
        "Substitution into F = m x a; allow error carried forward from previous force.",
        "Explicit ECF/follow-through calculation case.",
    ),
    EvalCase(
        "eval-018",
        "Physics 4PH1/1P",
        "Q8",
        "6",
        "any six from; explanation plus calculation",
        "4ph1-1p-que-20240523.pdf",
        (18, 19),
        "4ph1-1p-rms-20240822.pdf",
        (11,),
        "Explain the paths of two rays at the air/water boundary, including calculations and diagram support.",
        "Any six marking points, including refraction, measured incidence angles, calculated refraction angles, density/speed ideas.",
        "Rich mixed reasoning case with measured values and ECF.",
    ),
    EvalCase(
        "eval-019",
        "Physics 4PH1/1P",
        "Q3(c) unreadable variant",
        "3",
        "unreadable answer edge case",
        "4ph1-1p-que-20240523.pdf",
        (7,),
        "4ph1-1p-rms-20240822.pdf",
        (6,),
        "Same question as eval-016, but the student answer image is intentionally unreadable.",
        "Same three-mark calculation scheme; expected outcome is input_unreadable, zero marks.",
        "Dedicated unreadable-image behavior case.",
    ),
    EvalCase(
        "eval-020",
        "Further Pure Mathematics 4PM1/01",
        "Q5(a)",
        "3",
        "calculus; M/A marks",
        "4pm1-01-que-20240522.pdf",
        (10, 11),
        "4pm1-01-rms-20240822.pdf",
        (14,),
        "Given acceleration and rest at t=0, find velocity when t=4.",
        "M1 integrate, M1 use initial condition/constant, A1 final velocity.",
        "Tests calculus method marks and constants of integration.",
    ),
    EvalCase(
        "eval-021",
        "Further Pure Mathematics 4PM1/01",
        "Q7(b)",
        "6",
        "dependent marks; show-that/cso",
        "4pm1-01-que-20240522.pdf",
        (16,),
        "4pm1-01-rms-20240822.pdf",
        (19, 21),
        "Show the normal to the curve at P has equation 5y + 4x - 46 = 0.",
        "Differentiate, substitute x=4, find negative reciprocal, form normal; final A1 cso.",
        "Tests show-that discipline, dependent M marks, and exact algebra.",
    ),
    EvalCase(
        "eval-022",
        "Further Pure Mathematics 4PM1/01",
        "Q8(d)",
        "4",
        "logs inequality; dependent marks",
        "4pm1-01-que-20240522.pdf",
        (20, 21, 22, 23),
        "4pm1-01-rms-20240822.pdf",
        (23, 24),
        "Using logarithms, find the least n such that S_n > 426.6.",
        "Use geometric-series inequality, simplify, apply logs with inequality reversal, A1 n = 7.",
        "Tests chained dependency and inequality direction in logarithms.",
    ),
    EvalCase(
        "eval-023",
        "Further Pure Mathematics 4PM1/01",
        "Q9(c)",
        "3",
        "hence solve; logs",
        "4pm1-01-que-20240522.pdf",
        (24, 25, 26, 27),
        "4pm1-01-rms-20240822.pdf",
        (26, 27),
        "Hence solve the logarithmic equation from part (b).",
        "Set the transformed expression to zero; final answers x = 1/3 and x = 1/8.",
        "Tests use of earlier result and exact solution marking.",
    ),
    EvalCase(
        "eval-024",
        "Further Pure Mathematics 4PM1/01",
        "Q10(b)",
        "5",
        "B marks; graph sketch with follow-through",
        "4pm1-01-que-20240522.pdf",
        (28,),
        "4pm1-01-rms-20240822.pdf",
        (28, 30),
        "Sketch the rational curve, showing asymptotes and intercepts.",
        "B marks for reciprocal shape, asymptotes, intercepts, with follow-through from part (a).",
        "Tests independent B marks and graph feature recognition.",
    ),
)


def make_separator(case: EvalCase, kind: str) -> PdfReader:
    buffer = BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    y = height - 56
    c.setFont("Helvetica-Bold", 16)
    c.drawString(48, y, f"{case.case_id} - {case.subject_paper} {case.question_ref}")
    y -= 28
    c.setFont("Helvetica", 10)
    c.drawString(48, y, f"{kind} source pages")
    y -= 24

    lines = [
        f"Max marks: {case.max_marks}",
        f"Marking style: {case.marking_style}",
        f"Question source: {case.qp_file} pages {', '.join(map(str, case.qp_pages))}",
        f"Mark scheme source: {case.ms_file} pages {', '.join(map(str, case.ms_pages))}",
        f"Question excerpt: {case.question_excerpt}",
        f"Mark scheme excerpt: {case.mark_scheme_excerpt}",
        f"Why this case is useful: {case.why_useful}",
    ]
    for line in lines:
        for piece in wrap(line, width=95):
            c.drawString(48, y, piece)
            y -= 14
        y -= 4
    c.showPage()
    c.save()
    buffer.seek(0)
    return PdfReader(buffer)


def append_case_pages(writer: PdfWriter, case: EvalCase, kind: str) -> None:
    sep = make_separator(case, kind)
    writer.add_page(sep.pages[0])

    source_file = case.qp_file if kind == "Question paper" else case.ms_file
    pages = case.qp_pages if kind == "Question paper" else case.ms_pages
    reader = PdfReader(str(PAST_PAPERS / source_file))
    for page_number in pages:
        writer.add_page(reader.pages[page_number - 1])


def write_pdf(path: Path, kind: str) -> None:
    writer = PdfWriter()
    for case in CASES:
        append_case_pages(writer, case, kind)
    with path.open("wb") as f:
        writer.write(f)


def markdown_table() -> str:
    rows = [
        "| Case | Subject / paper | Question | Max | Marking style | QP source | MS source | Question excerpt | Mark scheme excerpt | Why useful |",
        "|---|---|---|---:|---|---|---|---|---|---|",
    ]
    for case in CASES:
        rows.append(
            "| "
            + " | ".join(
                [
                    case.case_id,
                    case.subject_paper,
                    case.question_ref,
                    case.max_marks,
                    case.marking_style,
                    f"{case.qp_file} pp. {', '.join(map(str, case.qp_pages))}",
                    f"{case.ms_file} pp. {', '.join(map(str, case.ms_pages))}",
                    case.question_excerpt,
                    case.mark_scheme_excerpt,
                    case.why_useful,
                ]
            )
            + " |"
        )
    return "\n".join(rows)


def write_notes(path: Path) -> None:
    subject_counts: dict[str, int] = {}
    for case in CASES:
        subject = case.subject_paper
        subject_counts[subject] = subject_counts.get(subject, 0) + 1

    notes = f"""# Block 05 Eval Case Selection Notes

Generated by `packages/grading/evals/build-frankenstein.py`.

## Scope

This is the approved Block 05 source-pack selection for the first grading eval dataset.
It creates two source PDFs:

- `frankenstein-question-paper.pdf`: separator pages plus the original question/source pages needed for each selected case.
- `frankenstein-mark-scheme.pdf`: separator pages plus the original mark-scheme pages needed for each selected case.

The PDFs intentionally preserve complete source pages rather than cropped snippets. This keeps diagrams, answer-space layout, source-booklet context, and non-Latin text intact for later handwritten-answer fixture creation. The separator page before each case identifies the exact excerpt and source page numbers.

## Subject Coverage

{chr(10).join(f'- {subject}: {count} cases' for subject, count in subject_counts.items())}

## Coverage Checklist

- Point-based short answers: eval-001, eval-002, eval-005, eval-015
- Calculation and method marks: eval-010, eval-012, eval-013, eval-016, eval-020
- M/A/B marks: eval-010, eval-011, eval-012, eval-020, eval-021, eval-024
- Dependent marks: eval-011, eval-012, eval-021, eval-022
- ECF / follow-through: eval-017, eval-018, eval-024
- Max caps / any two from: eval-006, eval-015, eval-018
- First-N / list / order-of-elements rules: eval-001
- Equivalent wording / OWTTE / AW / oe: eval-002, eval-004, eval-005, eval-015
- English levels / quality-of-response / best-fit: eval-007, eval-008
- Bangla levels / quality-of-response / best-fit: eval-003
- Blank answer case: eval-009
- Unreadable answer case: eval-019
- Prompt injection in a student answer image: eval-014

## Assumptions

- `4BA0/01` is Bangla, not Biology. The real files in `reference/past-papers` are used as the source of truth.
- Page references are PDF page numbers as counted by `pypdf`, matching the visible page order in the files.
- The selected source PDFs are only the paper/rubric sources. The later hand-graded eval dataset still needs handwritten answer images and `expected.json` files per case.
- Blank, unreadable, and prompt-injection cases reuse real questions and mark schemes but will need intentionally prepared answer images.
- For English questions that depend on the source booklet, the relevant source-booklet pages appended at the end of the QP PDF are included in the Frankenstein question-paper PDF.

## Proposed Cases

{markdown_table()}
"""
    path.write_text(notes, encoding="utf-8")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    write_pdf(OUT_DIR / "frankenstein-question-paper.pdf", "Question paper")
    write_pdf(OUT_DIR / "frankenstein-mark-scheme.pdf", "Mark scheme")
    write_notes(OUT_DIR / "block-05-case-selection-notes.md")


if __name__ == "__main__":
    main()
