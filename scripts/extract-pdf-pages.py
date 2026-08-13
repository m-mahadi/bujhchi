"""Extract selected 1-based PDF pages into a smaller PDF for Mistral OCR."""

from __future__ import annotations

import argparse
import json
import sys
import tempfile
from pathlib import Path

import fitz


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--pdf", required=True)
    parser.add_argument("--pages", required=True, help="Comma-separated 1-based page numbers")
    args = parser.parse_args()

    pdf_path = Path(args.pdf)
    page_numbers = [int(part.strip()) for part in args.pages.split(",") if part.strip()]
    doc = fitz.open(pdf_path)

    try:
        out_path = Path(tempfile.mkstemp(suffix=".pdf")[1])
        subset = fitz.open()
        for page_number in page_numbers:
            if page_number < 1 or page_number > doc.page_count:
                raise ValueError(
                    f"Page {page_number} out of range for {pdf_path.name} ({doc.page_count} pages)"
                )
            subset.insert_pdf(doc, from_page=page_number - 1, to_page=page_number - 1)

        subset.save(out_path)
        subset.close()

        payload = {
            "pdf_path": str(out_path),
            "page_count": len(page_numbers),
            "source_page_numbers": page_numbers,
        }
        sys.stdout.write(json.dumps(payload))
        return 0
    finally:
        doc.close()


if __name__ == "__main__":
    raise SystemExit(main())
