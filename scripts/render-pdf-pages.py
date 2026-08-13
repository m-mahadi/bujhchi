"""Render selected 1-based PDF pages to PNG files for extract-materials-once."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import fitz


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--pdf", required=True)
    parser.add_argument("--pages", required=True, help="Comma-separated 1-based page numbers")
    parser.add_argument("--out-dir", required=True)
    args = parser.parse_args()

    pdf_path = Path(args.pdf)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    page_numbers = [int(part.strip()) for part in args.pages.split(",") if part.strip()]
    doc = fitz.open(pdf_path)
    rendered: list[dict[str, int | str]] = []

    try:
        for index, page_number in enumerate(page_numbers, start=1):
            if page_number < 1 or page_number > doc.page_count:
                raise ValueError(f"Page {page_number} out of range for {pdf_path.name} ({doc.page_count} pages)")

            page = doc.load_page(page_number - 1)
            pix = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
            out_path = out_dir / f"page-{index}.png"
            pix.save(out_path)
            rendered.append({"page_number": index, "source_page_number": page_number, "path": str(out_path)})

        payload = {"page_count": len(rendered), "pages": rendered}
        sys.stdout.write(json.dumps(payload))
        return 0
    finally:
        doc.close()


if __name__ == "__main__":
    raise SystemExit(main())
