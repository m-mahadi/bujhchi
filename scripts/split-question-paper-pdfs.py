"""Split question-paper PDFs into per-question context PDFs.

This is a local validation tool for Block 20's context-document contract. It
finds likely top-level question starts from text positions, clips only the
regions belonging to that question, and appends required source-booklet regions
when the question paper says the student must read them.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable

import fitz


QUESTION_LINE_RE = re.compile(r"^\s*(\d{1,2})(?:\s*(\([a-z]\)))?\s+(.+)", re.IGNORECASE)
QUESTION_DIGIT_RE = re.compile(r"^\s*(\d{1,2})\s*$")
TOTAL_FOR_RE = re.compile(r"total\s+for\s+question", re.IGNORECASE)
TOTAL_FOR_QUESTION_RE = re.compile(r"total\s+for\s+question\s+(\d{1,2})", re.IGNORECASE)
TEXT_HEADING_RE = re.compile(r"^\s*Text\s+(One|Two|Three|Four|Five)\s*$", re.IGNORECASE)
ANSWER_PLACEHOLDER_RE = re.compile(r"^[.\s_]+$")
PAGE_CODE_RE = re.compile(r"^\*?P\d+[A-Z]?\d*\*?$", re.IGNORECASE)
SOURCE_CREDITS_RE = re.compile(r"^(sources taken|photograph\s+\d|https?://)", re.IGNORECASE)
BOILERPLATE_RE = re.compile(
    r"^(turn over|do not write|candidate|centre number|paper reference|total marks|"
    r"please check|copyright|blank page|paper|reference|pearson edexcel|morning|"
    r"thursday|source booklet$|do not return this booklet|[*.]*p\d+[a-z]?\d*[*.]*)",
    re.IGNORECASE,
)
PRELUDE_RE = re.compile(
    r"\b(section [a-z]|reading|writing|answer all|answer one|you should spend|"
    r"read text|refer to both|use ideas from|write approximately|either|or|"
    r"do not re-tell|instructions?)\b",
    re.IGNORECASE,
)
EXTERNAL_CONTEXT_RE = re.compile(
    r"\b(source booklet|insert|enclosed|table\s+\d+(?:\.\d+)?\s*\(insert\)|"
    r"fig(?:ure)?\.\s*\d+(?:\.\d+)?\s*\(insert\))\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Line:
    page_index: int
    text: str
    x0: float
    y0: float
    x1: float
    y1: float


@dataclass(frozen=True)
class QuestionStart:
    number: int
    label: str
    page_index: int
    y0: float
    y1: float
    confidence: float
    snippet: str


@dataclass(frozen=True)
class ClipRegion:
    page_index: int
    top: float
    bottom: float
    kind: str
    label: str


@dataclass(frozen=True)
class SourceSection:
    name: str
    page_indexes: tuple[int, ...]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--out-dir",
        default=None,
        help="Output directory. Defaults to artifacts/block-20-question-context-pdfs/<timestamp>.",
    )
    parser.add_argument(
        "--clean",
        action="store_true",
        help="Delete existing files in --out-dir before regenerating. Only allowed inside artifacts/block-20-question-context-pdfs.",
    )
    parser.add_argument(
        "--include-cambridge-spike",
        action="store_true",
        help="Also process the Cambridge official fixture in reference/spikes.",
    )
    parser.add_argument("pdfs", nargs="*", help="Question-paper PDFs to split. Defaults to reference/past-papers/*-que-*.pdf.")
    args = parser.parse_args()

    repo_root = Path.cwd()
    pdfs = [Path(p) for p in args.pdfs] if args.pdfs else sorted((repo_root / "reference" / "past-papers").glob("*-que-*.pdf"))
    if args.include_cambridge_spike:
        pdfs.append(
            repo_root
            / "reference"
            / "spikes"
            / "grading-spike-01"
            / "official-fixtures"
            / "cambridge-geography-0460-paper4-qp.pdf"
        )

    timestamp = dt.datetime.now(dt.UTC).strftime("%Y%m%dT%H%M%SZ")
    out_dir = Path(args.out_dir) if args.out_dir else repo_root / "artifacts" / "block-20-question-context-pdfs" / timestamp
    if args.clean and out_dir.exists():
        clean_output_dir(repo_root, out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    manifest: dict[str, Any] = {
        "schema_version": 2,
        "generated_at": timestamp,
        "strategy": (
            "region-level top-level question split; question regions are clipped to avoid "
            "neighbour-question bleed, and embedded source-booklet regions are appended when required"
        ),
        "papers": [],
    }

    for pdf_path in pdfs:
        if not pdf_path.exists():
            raise FileNotFoundError(pdf_path)
        manifest["papers"].append(split_pdf(pdf_path, out_dir))

    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    write_index(out_dir, manifest)
    print(json.dumps({"out_dir": str(out_dir), "papers": len(manifest["papers"])}, indent=2))
    return 0


def clean_output_dir(repo_root: Path, out_dir: Path) -> None:
    resolved = out_dir.resolve()
    allowed_root = (repo_root / "artifacts" / "block-20-question-context-pdfs").resolve()
    if resolved == allowed_root or allowed_root not in resolved.parents:
        raise ValueError(f"Refusing to clean output directory outside artifact root: {resolved}")
    for child in resolved.iterdir():
        if child.is_dir():
            shutil.rmtree(child)
        else:
            child.unlink()


def split_pdf(pdf_path: Path, out_root: Path) -> dict[str, Any]:
    doc = fitz.open(pdf_path)
    try:
        lines_by_page = [extract_lines(doc, page_index) for page_index in range(doc.page_count)]
        starts = discover_question_starts(lines_by_page, doc)
        source_sections = discover_source_sections(lines_by_page)
        required_contexts = assign_required_contexts(starts, lines_by_page, source_sections)
        paper_dir = out_root / safe_stem(pdf_path.stem)
        paper_dir.mkdir(parents=True, exist_ok=True)

        questions: list[dict[str, Any]] = []
        warnings: list[str] = []
        if not starts:
            warnings.append("No top-level question starts detected; no question PDFs generated.")
        warnings.extend(sequence_warnings(starts))

        for index, start in enumerate(starts):
            next_start = starts[index + 1] if index + 1 < len(starts) else None
            previous_start = starts[index - 1] if index > 0 else None
            question_regions, region_warnings = build_question_regions(
                doc,
                lines_by_page,
                start,
                next_start,
                previous_start,
            )
            needed_context_names = required_contexts.get(start.label, [])
            context_regions, context_warnings = build_source_context_regions(source_sections, needed_context_names, doc)
            external_refs = detect_external_context(lines_by_page, question_regions)
            unresolved_refs = unresolved_external_refs(external_refs, source_sections)
            context_complete = not context_warnings and not unresolved_refs
            question_warnings = [*region_warnings, *context_warnings]
            if unresolved_refs:
                question_warnings.append(
                    "External context referenced but no matching source pages were found: "
                    + ", ".join(unresolved_refs)
                )
            if not context_complete:
                question_warnings.append("Context is incomplete; manual source/insert PDF is required.")

            out_name = f"q-{start.label.zfill(2)}.pdf"
            out_path = paper_dir / out_name
            output_regions = [*question_regions, *context_regions]
            if not output_regions:
                raise RuntimeError(f"No regions selected for {pdf_path} Q{start.label}")
            write_clipped_pdf(doc, output_regions, out_path)
            digest = sha256_file(out_path)
            questions.append(
                {
                    "display_order": index + 1,
                    "question_number": start.label,
                    "source_pdf": str(pdf_path),
                    "context_pdf": str(out_path),
                    "page_count": len(output_regions),
                    "sha256": digest,
                    "detection_confidence": start.confidence,
                    "start_snippet": start.snippet,
                    "question_regions": [region_to_manifest(region, doc) for region in question_regions],
                    "question_source_page_numbers": unique_page_numbers(question_regions),
                    "required_source_contexts": needed_context_names,
                    "source_context_regions": [region_to_manifest(region, doc) for region in context_regions],
                    "source_context_page_numbers": unique_page_numbers(context_regions),
                    "external_context_references": external_refs,
                    "context_complete": context_complete,
                    "warnings": question_warnings,
                }
            )

        return {
            "source_pdf": str(pdf_path),
            "page_count": doc.page_count,
            "question_count": len(questions),
            "embedded_source_sections": [
                {"name": section.name, "page_numbers": [page + 1 for page in section.page_indexes]}
                for section in source_sections.values()
            ],
            "questions": questions,
            "warnings": warnings,
        }
    finally:
        doc.close()


def extract_lines(doc: fitz.Document, page_index: int) -> list[Line]:
    page = doc.load_page(page_index)
    words = page.get_text("words")
    grouped: dict[tuple[int, int], list[tuple[float, float, float, float, str]]] = {}
    for word in words:
        x0, y0, x1, y1, text, block_no, line_no, _word_no = word
        grouped.setdefault((int(block_no), int(line_no)), []).append((x0, y0, x1, y1, str(text)))

    lines: list[Line] = []
    for parts in grouped.values():
        parts.sort(key=lambda part: part[0])
        text = " ".join(part[4] for part in parts).strip()
        if not text:
            continue
        lines.append(
            Line(
                page_index=page_index,
                text=normalize_line_text(text),
                x0=min(part[0] for part in parts),
                y0=min(part[1] for part in parts),
                x1=max(part[2] for part in parts),
                y1=max(part[3] for part in parts),
            )
        )
    return sorted(lines, key=lambda line: (line.y0, line.x0))


def discover_question_starts(lines_by_page: list[list[Line]], doc: fitz.Document) -> list[QuestionStart]:
    raw: list[QuestionStart] = []
    for page_index, lines in enumerate(lines_by_page):
        page_height = doc.load_page(page_index).rect.height
        for line_index, line in enumerate(lines):
            if line.y0 > page_height - 90 or line.x0 > 86:
                continue
            if TOTAL_FOR_RE.search(line.text) or is_boilerplate(line.text):
                continue

            text_match = QUESTION_LINE_RE.match(line.text)
            if text_match:
                number = int(text_match.group(1))
                suffix = normalize_suffix(text_match.group(2) or "")
                remainder = (text_match.group(3) or "").strip()
                if plausible_question_number(number) and plausible_remainder(remainder):
                    raw.append(
                        QuestionStart(
                            number=number,
                            label=str(number),
                            page_index=page_index,
                            y0=line.y0,
                            y1=line.y1,
                            confidence=0.95,
                            snippet=f"{number}{suffix} {remainder}".strip()[:180],
                        )
                    )
                continue

            digit_match = QUESTION_DIGIT_RE.match(line.text)
            if digit_match and line.x0 <= 70 and line.y0 <= page_height - 120:
                number = int(digit_match.group(1))
                next_line = next_content_line(lines, line_index)
                if (
                    plausible_question_number(number)
                    and next_line is not None
                    and not is_boilerplate(next_line.text)
                    and not TOTAL_FOR_RE.search(next_line.text)
                ):
                    raw.append(
                        QuestionStart(
                            number=number,
                            label=str(number),
                            page_index=page_index,
                            y0=line.y0,
                            y1=line.y1,
                            confidence=0.75,
                            snippet=f"{line.text} {next_line.text}"[:180],
                        )
                    )

    return filter_sequence(raw, doc.page_count)


def filter_sequence(candidates: list[QuestionStart], page_count: int) -> list[QuestionStart]:
    candidates = sorted(candidates, key=lambda item: (item.page_index, item.y0, item.number))
    accepted: list[QuestionStart] = []
    expected = 1
    for candidate in candidates:
        if candidate.number == expected:
            accepted.append(candidate)
            expected += 1
        elif accepted and candidate.number > expected and candidate.number <= expected + 2:
            accepted.append(candidate)
            expected = candidate.number + 1
        elif not accepted and candidate.number == 1:
            accepted.append(candidate)
            expected = 2

    if accepted:
        return accepted

    seen: set[int] = set()
    fallback: list[QuestionStart] = []
    for candidate in candidates:
        if candidate.number in seen:
            continue
        seen.add(candidate.number)
        fallback.append(candidate)
    return fallback[: max(0, page_count)]


def sequence_warnings(starts: list[QuestionStart]) -> list[str]:
    warnings: list[str] = []
    expected = 1
    for start in starts:
        if start.number != expected:
            warnings.append(f"Question sequence gap or jump: expected {expected}, detected {start.number}.")
            expected = start.number
        expected += 1
    return warnings


def discover_source_sections(lines_by_page: list[list[Line]]) -> dict[str, SourceSection]:
    starts: list[tuple[str, int]] = []
    for page_index, lines in enumerate(lines_by_page):
        for line in lines:
            match = TEXT_HEADING_RE.match(line.text)
            if match:
                name = f"Text {match.group(1).title()}"
                starts.append((name, page_index))
                break

    sections: dict[str, SourceSection] = {}
    for index, (name, start_page) in enumerate(starts):
        stop_page = starts[index + 1][1] - 1 if index + 1 < len(starts) else len(lines_by_page) - 1
        pages = trim_source_context_pages(lines_by_page, range(start_page, stop_page + 1))
        if pages:
            sections[name.lower()] = SourceSection(name=name, page_indexes=tuple(pages))
    return sections


def trim_source_context_pages(lines_by_page: list[list[Line]], page_indexes: Iterable[int]) -> list[int]:
    kept: list[int] = []
    for page_index in page_indexes:
        if page_has_source_credits(lines_by_page[page_index]) or not meaningful_lines(lines_by_page[page_index]):
            if kept:
                break
            continue
        kept.append(page_index)
    return kept


def assign_required_contexts(
    starts: list[QuestionStart],
    lines_by_page: list[list[Line]],
    source_sections: dict[str, SourceSection],
) -> dict[str, list[str]]:
    if not source_sections:
        return {start.label: [] for start in starts}

    linear_lines = [line for page_lines in lines_by_page for line in page_lines]
    linear_lines.sort(key=lambda line: (line.page_index, line.y0, line.x0))
    cursor = 0
    active: list[str] = []
    assigned: dict[str, list[str]] = {}
    source_names = [section.name for section in source_sections.values()]

    for start in starts:
        while cursor < len(linear_lines):
            line = linear_lines[cursor]
            if (line.page_index, line.y0, line.x0) >= (start.page_index, start.y0, 0):
                break
            active = update_context_state(active, line.text, source_names)
            cursor += 1
        assigned[start.label] = active[:]
    return assigned


def update_context_state(active: list[str], text: str, source_names: list[str]) -> list[str]:
    lower = text.lower()
    if "section c" in lower or "do not re-tell" in lower:
        return []
    both_texts = [name for name in source_names if name.lower() in {"text one", "text two"}]
    if "both text one and text two" in lower or "use ideas from both text one and text two" in lower:
        return both_texts
    for name in source_names:
        name_lower = name.lower()
        if f"read {name_lower}" in lower or f"{name_lower} in the source booklet" in lower:
            return [name]
    return active


def build_question_regions(
    doc: fitz.Document,
    lines_by_page: list[list[Line]],
    start: QuestionStart,
    next_start: QuestionStart | None,
    previous_start: QuestionStart | None,
) -> tuple[list[ClipRegion], list[str]]:
    warnings: list[str] = []
    end_line = find_total_line(lines_by_page, start, next_start)
    if end_line:
        end_page = end_line.page_index
    elif next_start:
        end_page = next_start.page_index
    else:
        end_page = find_last_meaningful_page(lines_by_page, start)

    regions: list[ClipRegion] = []
    skipped_pages: list[int] = []
    shared_prelude = shared_prelude_region(doc, lines_by_page, start, previous_start)
    if shared_prelude:
        regions.append(shared_prelude)
    for page_index in range(start.page_index, end_page + 1):
        page = doc.load_page(page_index)
        top = content_top(page)
        bottom = content_bottom(page)
        if page_index == start.page_index:
            top = question_top(lines_by_page[page_index], start, previous_start)
        if end_line and page_index == end_line.page_index:
            bottom = min(bottom, end_line.y1 + 10)
        elif next_start and page_index == next_start.page_index:
            bottom = min(bottom, next_start.y0 - 8)

        if bottom <= top + 20:
            continue
        region = ClipRegion(page_index=page_index, top=max(0, top), bottom=min(page.rect.height, bottom), kind="question", label=f"Q{start.label}")
        if page_index == start.page_index or region_has_content(doc, lines_by_page[page_index], region):
            regions.append(region)
        else:
            skipped_pages.append(page_index + 1)

    if skipped_pages:
        warnings.append("Trimmed answer-only/blank continuation page(s): " + range_slug(skipped_pages) + ".")
    if not end_line and next_start is None:
        warnings.append("Final question had no explicit next question boundary; trimmed to last meaningful content page.")
    return regions, warnings


def shared_prelude_region(
    doc: fitz.Document,
    lines_by_page: list[list[Line]],
    start: QuestionStart,
    previous_start: QuestionStart | None,
) -> ClipRegion | None:
    if not previous_start or previous_start.page_index != start.page_index:
        return None
    lines = lines_by_page[start.page_index]
    prelude_lines = [
        line
        for line in lines
        if line.y0 < previous_start.y0
        and PRELUDE_RE.search(line.text)
        and not is_boilerplate(line.text)
    ]
    if not prelude_lines:
        return None
    page = doc.load_page(start.page_index)
    top = max(0, min(line.y0 for line in prelude_lines) - 8)
    first_question_after_prelude = min(
        (
            line.y0
            for line in lines
            if line.y0 > top
            and line.y0 < start.y0
            and (
                (line.x0 <= 86 and (QUESTION_LINE_RE.match(line.text) or QUESTION_DIGIT_RE.match(line.text)))
                or line.text.strip().upper() in {"EITHER", "OR"}
            )
        ),
        default=previous_start.y0,
    )
    bottom = min(first_question_after_prelude - 8, content_bottom(page))
    if bottom <= top + 20:
        return None
    return ClipRegion(page_index=start.page_index, top=top, bottom=bottom, kind="context_prelude", label=f"Q{start.label} prelude")


def question_top(lines: list[Line], start: QuestionStart, previous_start: QuestionStart | None) -> float:
    lower_bound = previous_start.y1 if previous_start and previous_start.page_index == start.page_index else 0
    prelude_lines = [
        line
        for line in lines
        if lower_bound < line.y0 < start.y0
        and PRELUDE_RE.search(line.text)
        and not is_boilerplate(line.text)
    ]
    if prelude_lines:
        return max(0, min(line.y0 for line in prelude_lines) - 8)
    return max(0, start.y0 - 8)


def find_total_line(
    lines_by_page: list[list[Line]],
    start: QuestionStart,
    next_start: QuestionStart | None,
) -> Line | None:
    for page_index in range(start.page_index, len(lines_by_page)):
        for line in lines_by_page[page_index]:
            if (page_index, line.y0) <= (start.page_index, start.y0):
                continue
            if next_start and (page_index, line.y0) >= (next_start.page_index, next_start.y0):
                return None
            match = TOTAL_FOR_QUESTION_RE.search(line.text)
            if match and int(match.group(1)) == start.number:
                return line
    return None


def find_last_meaningful_page(lines_by_page: list[list[Line]], start: QuestionStart) -> int:
    last = start.page_index
    for page_index in range(start.page_index, len(lines_by_page)):
        lines = [
            line
            for line in lines_by_page[page_index]
            if (page_index, line.y0) > (start.page_index, start.y0)
            and is_meaningful_line(line.text)
        ]
        if lines:
            last = page_index
    return last


def build_source_context_regions(
    source_sections: dict[str, SourceSection],
    needed_context_names: list[str],
    doc: fitz.Document,
) -> tuple[list[ClipRegion], list[str]]:
    regions: list[ClipRegion] = []
    warnings: list[str] = []
    seen_pages: set[tuple[str, int]] = set()
    for name in needed_context_names:
        section = source_sections.get(name.lower())
        if not section:
            warnings.append(f"Required source context was not found in this PDF: {name}.")
            continue
        for page_index in section.page_indexes:
            key = (section.name.lower(), page_index)
            if key in seen_pages:
                continue
            seen_pages.add(key)
            page = doc.load_page(page_index)
            regions.append(
                ClipRegion(
                    page_index=page_index,
                    top=content_top(page),
                    bottom=content_bottom(page),
                    kind="source_context",
                    label=section.name,
                )
            )
    return regions, warnings


def detect_external_context(lines_by_page: list[list[Line]], regions: list[ClipRegion]) -> list[str]:
    refs: list[str] = []
    seen: set[str] = set()
    for region in regions:
        for line in lines_in_region(lines_by_page[region.page_index], region):
            for match in EXTERNAL_CONTEXT_RE.finditer(line.text):
                ref = match.group(0).strip()
                key = ref.lower()
                if key not in seen:
                    seen.add(key)
                    refs.append(ref)
    return refs


def unresolved_external_refs(refs: list[str], source_sections: dict[str, SourceSection]) -> list[str]:
    unresolved: list[str] = []
    has_source_booklet = bool(source_sections)
    for ref in refs:
        lower = ref.lower()
        if "source booklet" in lower and has_source_booklet:
            continue
        unresolved.append(ref)
    return unresolved


def write_clipped_pdf(doc: fitz.Document, regions: list[ClipRegion], out_path: Path) -> None:
    subset = fitz.open()
    try:
        for region in regions:
            page = doc.load_page(region.page_index)
            clip = fitz.Rect(0, max(0, region.top), page.rect.width, min(page.rect.height, region.bottom))
            if clip.height <= 20 or clip.width <= 20:
                continue
            out_page = subset.new_page(width=clip.width, height=clip.height)
            out_page.show_pdf_page(out_page.rect, doc, region.page_index, clip=clip)
        if subset.page_count == 0:
            raise RuntimeError(f"No clipped pages were written for {out_path}")
        subset.save(out_path, garbage=4, deflate=True)
    finally:
        subset.close()


def region_has_content(doc: fitz.Document, lines: list[Line], region: ClipRegion) -> bool:
    if meaningful_lines(lines_in_region(lines, region)):
        return True
    return has_visual_content(doc.load_page(region.page_index), region)


def has_visual_content(page: fitz.Page, region: ClipRegion) -> bool:
    clip = fitz.Rect(0, region.top, page.rect.width, region.bottom)
    central_clip = fitz.Rect(34, region.top, page.rect.width - 34, region.bottom)
    for image in page.get_images(full=True):
        xref = image[0]
        for rect in page.get_image_rects(xref):
            if rect.intersects(central_clip) and rect.get_area() > 1000 and rect.width > 18 and rect.height > 18:
                return True
    for drawing in page.get_drawings():
        rect = drawing.get("rect")
        if not rect or not rect.intersects(clip):
            continue
        if rect.width > page.rect.width * 0.82 and rect.height > page.rect.height * 0.75:
            continue
        if rect.intersects(central_clip) and rect.width > 20 and rect.height > 20 and rect.get_area() > 800:
            return True
    return False


def lines_in_region(lines: list[Line], region: ClipRegion) -> list[Line]:
    return [line for line in lines if line.y1 >= region.top and line.y0 <= region.bottom]


def meaningful_lines(lines: Iterable[Line]) -> list[Line]:
    return [line for line in lines if is_meaningful_line(line.text)]


def is_meaningful_line(text: str) -> bool:
    stripped = normalize_line_text(text)
    if not stripped:
        return False
    if is_boilerplate(stripped) or TOTAL_FOR_RE.search(stripped):
        return False
    if ANSWER_PLACEHOLDER_RE.match(stripped):
        return False
    if not any(char.isalnum() for char in stripped):
        return False
    if PAGE_CODE_RE.match(stripped):
        return False
    if SOURCE_CREDITS_RE.search(stripped):
        return False
    if len(stripped) <= 2 and not stripped.isalpha():
        return False
    return True


def is_boilerplate(text: str) -> bool:
    return bool(BOILERPLATE_RE.search(text))


def content_top(page: fitz.Page) -> float:
    return min(page.rect.height - 30, 36)


def content_bottom(page: fitz.Page) -> float:
    return max(40, page.rect.height - 36)


def region_to_manifest(region: ClipRegion, doc: fitz.Document) -> dict[str, Any]:
    page = doc.load_page(region.page_index)
    return {
        "kind": region.kind,
        "label": region.label,
        "source_page_number": region.page_index + 1,
        "clip": [0, round(region.top, 2), round(page.rect.width, 2), round(region.bottom, 2)],
    }


def unique_page_numbers(regions: list[ClipRegion]) -> list[int]:
    return sorted({region.page_index + 1 for region in regions})


def page_has_source_credits(lines: list[Line]) -> bool:
    return any(SOURCE_CREDITS_RE.search(line.text) for line in lines)


def normalize_line_text(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("\ufeff", "")).strip()


def normalize_suffix(value: str) -> str:
    return value.strip().strip("()").lower()


def plausible_question_number(number: int) -> bool:
    return 1 <= number <= 60


def plausible_remainder(text: str) -> bool:
    if not text:
        return False
    if len(text) <= 1 and text.isalpha():
        return False
    if is_boilerplate(text) or TOTAL_FOR_RE.search(text):
        return False
    return True


def next_content_line(lines: list[Line], line_index: int) -> Line | None:
    current = lines[line_index]
    for next_index in range(line_index + 1, min(len(lines), line_index + 16)):
        candidate = lines[next_index]
        if candidate.y0 - current.y0 > 320:
            break
        if is_meaningful_line(candidate.text):
            return candidate
    return None


def safe_stem(value: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]+", "-", value).strip("-")


def range_slug(page_numbers: list[int]) -> str:
    if not page_numbers:
        return "none"
    ranges: list[str] = []
    start = prev = page_numbers[0]
    for page_number in page_numbers[1:]:
        if page_number == prev + 1:
            prev = page_number
            continue
        ranges.append(str(start) if start == prev else f"{start}-{prev}")
        start = prev = page_number
    ranges.append(str(start) if start == prev else f"{start}-{prev}")
    return ",".join(ranges)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_index(out_dir: Path, manifest: dict[str, Any]) -> None:
    lines = [
        "# Block 20 Question Context PDF Validation",
        "",
        f"Generated at: {manifest['generated_at']}",
        "",
        "Each output PDF clips the original question-paper regions for one question. Required embedded source-booklet regions are appended after the question pages.",
        "",
    ]
    for paper in manifest["papers"]:
        lines.append(f"## {paper['source_pdf']}")
        lines.append("")
        lines.append(f"- source pages: {paper['page_count']}")
        lines.append(f"- detected questions: {paper['question_count']}")
        if paper["embedded_source_sections"]:
            contexts = "; ".join(
                f"{section['name']} pages {range_slug(section['page_numbers'])}"
                for section in paper["embedded_source_sections"]
            )
            lines.append(f"- embedded source contexts: {contexts}")
        for warning in paper["warnings"]:
            lines.append(f"- warning: {warning}")
        lines.append("")
        for question in paper["questions"]:
            refs = ", ".join(question["required_source_contexts"]) or "none"
            status = "complete" if question["context_complete"] else "incomplete"
            lines.append(
                f"- Q{question['question_number']}: question pages {range_slug(question['question_source_page_numbers'])}; "
                f"context {refs}; {status} -> `{question['context_pdf']}`"
            )
            for warning in question["warnings"]:
                lines.append(f"  - warning: {warning}")
        lines.append("")
    (out_dir / "README.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    raise SystemExit(main())
