import { readFileSync } from "node:fs";
import { join } from "node:path";

import "regenerator-runtime/runtime";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFFont, type PDFPage, rgb } from "pdf-lib";

export type PaperExportKind = "question" | "mark_scheme";

type PaperExportHeader = {
  title: string;
  subject: string;
  questionCount: number;
  totalMarks: number;
  estimatedMinutes: number;
  questionMarks?: Array<number | null>;
};

const A4 = { width: 595.28, height: 841.89 };
const INK = rgb(0.1, 0.14, 0.22);
const ACCENT = rgb(0.7, 0.23, 0.18);
const MUTED = rgb(0.45, 0.48, 0.55);
const BORDER = rgb(0.78, 0.8, 0.83);
const fontPackageRoot = join(process.cwd(), "..", "..", "node_modules", "@expo-google-fonts", "noto-serif-bengali");

const safeText = (value: string, max = 180) =>
  value
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number, maxLines = 2): string[] {
  const characters = Array.from(safeText(text) || "Untitled paper");
  const lines: string[] = [];
  let line = "";
  let truncated = false;

  for (const character of characters) {
    const candidate = `${line}${character}`;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
      continue;
    }

    const breakAt = line.lastIndexOf(" ");
    lines.push((breakAt > 0 ? line.slice(0, breakAt) : line).trim());
    line = `${breakAt > 0 ? line.slice(breakAt + 1) : ""}${character}`.trimStart();
    if (lines.length === maxLines) {
      truncated = true;
      break;
    }
  }

  if (!truncated && line) lines.push(line.trim());
  const result = lines.slice(0, maxLines);
  if (truncated) {
    let last = result[maxLines - 1] || "";
    while (last && font.widthOfTextAtSize(`${last}...`, size) > maxWidth) last = last.slice(0, -1);
    result[maxLines - 1] = `${last.trimEnd()}...`;
  }
  return result;
}

function drawMarksColumn(
  page: PDFPage,
  kind: PaperExportKind,
  marks: Array<{ number: number; marks: number | null }>,
  totalMarks: number,
  includeTotal: boolean,
  x: number,
  top: number,
  width: number,
  regular: PDFFont,
  bold: PDFFont,
) {
  const rowHeight = 18;
  const questionWidth = width * (kind === "question" ? 0.48 : 0.68);
  const marksWidth = width * (kind === "question" ? 0.26 : 0.32);
  const scoreWidth = width - questionWidth - marksWidth;
  const rows = [
    { question: "Question", marks: "Marks", score: kind === "question" ? "Score" : "" },
    ...marks.map((entry) => ({
      question: `Q${entry.number}`,
      marks: entry.marks == null ? "-" : String(entry.marks),
      score: "",
    })),
    ...(includeTotal ? [{ question: "Total", marks: String(totalMarks || "-"), score: "" }] : []),
  ];

  rows.forEach((row, index) => {
    const y = top - (index + 1) * rowHeight;
    page.drawRectangle({
      x,
      y,
      width,
      height: rowHeight,
      borderColor: BORDER,
      borderWidth: 0.75,
      ...(index === 0 ? { color: rgb(0.96, 0.96, 0.95) } : {}),
    });
    page.drawLine({ start: { x: x + questionWidth, y }, end: { x: x + questionWidth, y: y + rowHeight }, thickness: 0.75, color: BORDER });
    if (kind === "question") {
      page.drawLine({ start: { x: x + questionWidth + marksWidth, y }, end: { x: x + questionWidth + marksWidth, y: y + rowHeight }, thickness: 0.75, color: BORDER });
    }
    const font = index === 0 || (includeTotal && index === rows.length - 1) ? bold : regular;
    page.drawText(row.question, { x: x + 6, y: y + 5, size: 8, font, color: INK });
    const marksX = x + questionWidth + (marksWidth - font.widthOfTextAtSize(row.marks, 8)) / 2;
    page.drawText(row.marks, { x: marksX, y: y + 5, size: 8, font, color: INK });
    if (kind === "question" && row.score) {
      const scoreX = x + questionWidth + marksWidth + (scoreWidth - bold.widthOfTextAtSize(row.score, 8)) / 2;
      page.drawText(row.score, { x: scoreX, y: y + 5, size: 8, font: bold, color: INK });
    }
  });
}

function drawMarksTable(
  page: PDFPage,
  kind: PaperExportKind,
  questionMarks: Array<number | null>,
  totalMarks: number,
  top: number,
  regular: PDFFont,
  bold: PDFFont,
) {
  const margin = 54;
  const width = A4.width - margin * 2;
  page.drawText("For examiner's use", { x: margin, y: top + 9, size: 9, font: bold, color: INK });
  const rows = questionMarks.map((marks, index) => ({ number: index + 1, marks }));
  if (rows.length <= 12) {
    drawMarksColumn(page, kind, rows, totalMarks, true, margin, top, width, regular, bold);
    return;
  }

  const gap = 13;
  const columnWidth = (width - gap) / 2;
  const splitAt = Math.ceil(rows.length / 2);
  drawMarksColumn(page, kind, rows.slice(0, splitAt), totalMarks, false, margin, top, columnWidth, regular, bold);
  drawMarksColumn(page, kind, rows.slice(splitAt), totalMarks, true, margin + columnWidth + gap, top, columnWidth, regular, bold);
}

export async function mergeQuestionBankPdfs(
  kind: PaperExportKind,
  sources: Uint8Array[],
  header: PaperExportHeader,
): Promise<Uint8Array> {
  const output = await PDFDocument.create();
  output.registerFontkit(fontkit);
  const regular = await output.embedFont(
    readFileSync(join(fontPackageRoot, "400Regular", "NotoSerifBengali_400Regular.ttf")),
    { subset: false },
  );
  const bold = await output.embedFont(
    readFileSync(join(fontPackageRoot, "700Bold", "NotoSerifBengali_700Bold.ttf")),
    { subset: false },
  );
  const questionMarks = Array.from(
    { length: header.questionCount },
    (_, index) => header.questionMarks?.[index] ?? null,
  );
  const cover = output.addPage([A4.width, A4.height]);
  const label = kind === "question" ? "QUESTION PAPER" : "MARK SCHEME";

  cover.drawText("BUJHCHI", { x: 54, y: 790, size: 10, font: bold, color: INK });
  const titleLines = wrapText(header.title || "Untitled paper", bold, 20, A4.width - 108);
  titleLines.forEach((line, index) => cover.drawText(line, { x: 54, y: 753 - index * 25, size: 20, font: bold, color: INK }));
  const kickerY = 753 - titleLines.length * 25 - 8;
  cover.drawText(label, { x: 54, y: kickerY, size: 10, font: bold, color: ACCENT });
  cover.drawLine({ start: { x: 54, y: kickerY - 14 }, end: { x: 541.28, y: kickerY - 14 }, thickness: 1.25, color: INK });

  const details: Array<[string, string]> = [
    ["Subject", safeText(header.subject || "-")],
    ["Number of questions", String(header.questionCount)],
    ["Total marks", String(header.totalMarks || "-")],
  ];
  if (kind === "question") details.push(["Suggested duration", header.estimatedMinutes ? `${header.estimatedMinutes} minutes` : "-"]);
  const detailsTop = kickerY - 48;
  details.forEach(([name, value], index) => {
    const y = detailsTop - index * 21;
    cover.drawText(`${name}:`, { x: 54, y, size: 9, font: bold, color: INK });
    cover.drawText(value, { x: 176, y, size: 9, font: regular, color: INK });
  });

  if (kind === "question") {
    cover.drawText("Name: ____________________________________    Date: __________________", { x: 54, y: detailsTop - 108, size: 9, font: regular, color: INK });
    cover.drawText("Class: ____________________    Roll: ______________________________", { x: 54, y: detailsTop - 134, size: 9, font: regular, color: INK });
    drawMarksTable(cover, kind, questionMarks, header.totalMarks, detailsTop - 176, regular, bold);
  } else {
    drawMarksTable(cover, kind, questionMarks, header.totalMarks, detailsTop - 92, regular, bold);
  }
  cover.drawText("Assembled from original past-paper PDFs.", { x: 54, y: 55, size: 8, font: regular, color: MUTED });

  const bodyPages: PDFPage[] = [];
  for (let index = 0; index < sources.length; index += 1) {
    const source = await PDFDocument.load(sources[index] as Uint8Array);
    for (let pageIndex = 0; pageIndex < source.getPageCount(); pageIndex += 1) {
      const sourcePage = source.getPage(pageIndex);
      const embedded = await output.embedPage(sourcePage);
      const page = output.addPage([A4.width, A4.height]);
      const margin = 36;
      const bandHeight = 30;
      const contentWidth = A4.width - margin * 2;
      const contentHeight = A4.height - margin * 2 - bandHeight;
      const { width: sourceWidth, height: sourceHeight } = sourcePage.getSize();
      const scale = Math.min(1, contentWidth / sourceWidth, contentHeight / sourceHeight);
      const width = sourceWidth * scale;
      const height = sourceHeight * scale;
      page.drawPage(embedded, {
        x: margin + (contentWidth - width) / 2,
        y: margin + contentHeight - height,
        width,
        height,
      });

      const firstPage = pageIndex === 0;
      const labelText = firstPage ? `Question ${index + 1}` : `Question ${index + 1} (continued)`;
      const labelFont = firstPage ? bold : regular;
      const labelSize = firstPage ? 10 : 8;
      page.drawText(labelText, { x: margin, y: A4.height - margin - 18, size: labelSize, font: labelFont, color: firstPage ? INK : MUTED });
      if (firstPage) {
        const marks = questionMarks[index];
        const marksText = `[${marks == null ? "-" : marks} marks]`;
        page.drawText(marksText, {
          x: A4.width - margin - bold.widthOfTextAtSize(marksText, 9),
          y: A4.height - margin - 18,
          size: 9,
          font: bold,
          color: INK,
        });
      }
      page.drawLine({
        start: { x: margin, y: A4.height - margin - bandHeight },
        end: { x: A4.width - margin, y: A4.height - margin - bandHeight },
        thickness: 0.5,
        color: BORDER,
      });
      bodyPages.push(page);
    }
  }

  bodyPages.forEach((page, index) => {
    const footer = `Page ${index + 1} of ${bodyPages.length}`;
    page.drawText(footer, {
      x: (A4.width - regular.widthOfTextAtSize(footer, 8)) / 2,
      y: 17,
      size: 8,
      font: regular,
      color: MUTED,
    });
  });

  return output.save({ useObjectStreams: true });
}
