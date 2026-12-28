"""pdf2docx_convert.py — one PDF in, one layout-faithful .docx out.

Called by /api/annotate/convert with `python3 -I` (isolated mode) as:
    python3 -I pdf2docx_convert.py <input.pdf> <output.docx>

pdf2docx (built on PyMuPDF) reconstructs the PDF's real structure —
headings, paragraphs, tables, and figures as embedded images — so the
converted document keeps the original layout and stays fully editable.
"""

import os
import sys
import logging

# vendored dependencies (pdf2docx + PyMuPDF) — survive sandbox resets, no
# venv needed. With `python3 -I` site-packages is ignored, so this explicit
# path insert is the ONLY way the modules resolve.
_HERE = os.path.dirname(os.path.abspath(__file__))
_LIBS = os.path.join(_HERE, "py-libs")
if os.path.isdir(_LIBS):
    sys.path.insert(0, _LIBS)

# silence pdf2docx's chatty INFO logs (they'd spam the route's stderr)
logging.getLogger("pdf2docx").setLevel(logging.ERROR)


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: pdf2docx_convert.py <input.pdf> <output.docx>", file=sys.stderr)
        return 2
    pdf_path, docx_path = sys.argv[1], sys.argv[2]
    try:
        from pdf2docx import Converter

        cv = Converter(pdf_path)
        try:
            cv.convert(docx_path)
        finally:
            cv.close()
        return 0
    except Exception as exc:  # noqa: BLE001 — surfaced to the route as text
        print(f"pdf2docx failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
