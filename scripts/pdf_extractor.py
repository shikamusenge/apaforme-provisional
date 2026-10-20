#!/usr/bin/env python3
"""
APAFORME DS Provisional Test - PDF question extractor (column-aware).

The official PDF is a landscape Letter document laid out as a bordered table
with THREE side-by-side columns:

    KINYARWANDA | ENGLISH | FRANCAIS

Every question is one table row; the three columns carry the SAME question
number (1., 2., 3., ...). The correct answer is marked by wrapping its
option letter in parentheses, e.g. "(a) A driver" vs "b) A conveyor".

This script:
  1. Splits every page into its 3 language columns using the ruling lines of
     the top header separator (fallback: fixed boundaries).
  2. Rebuilds text lines per column and parses question text + (a)-(d) options.
  3. Detects the correct answer from the parenthesised option letter.
  4. Crops embedded raster images and attaches each to the question whose row
     vertically overlaps the image.

Output:
    data/questions.json            - structured trilingual question bank
    data/images/q0001.png ...      - cropped sign / signal images

Usage:
    python scripts/pdf_extractor.py "C:\\path\\to\\TABLE OF QUESTIONS CORRECT V_2X.pdf"
    python scripts/pdf_extractor.py "<pdf>" --sample 3        # debug: first 3 pages
    python scripts/pdf_extractor.py "<pdf>" --out mydata       # custom output dir
    python scripts/pdf_extractor.py "<pdf>" --images-only      # skip text, crops only

Dependencies:
    python -m pip install pdfplumber pillow
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import OrderedDict
from pathlib import Path

try:
    import pdfplumber
    from PIL import Image
except ImportError:
    print("Missing dependencies. Install with:  python -m pip install pdfplumber pillow")
    sys.exit(1)

# Make console printing robust for UTF-8 / odd PDF glyphs on Windows.
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except AttributeError:
    pass

COLUMN_LANGS = ("ki", "en", "fr")          # physical column order in the PDF
HEADER_WORDS = {"ikinyarwanda", "english", "francais", "français"}

# Fallback column x-ranges (points) derived from page 1 ruling lines:
#   49-306 / 306-509 / 508-726  (page width 792, landscape).
DEFAULT_COLUMNS = ((49.0, 306.0), (306.0, 509.0), (508.0, 726.0))

NUMBER_RE = re.compile(r"^(\d{1,3})\s*[.\u3002]\s*(.*)$")
# "3." followed by non-digit -> question start; "3.5" -> option continuation.
def is_question_start(line: str) -> tuple[int, str] | None:
    m = NUMBER_RE.match(line)
    if m and not m.group(2).startswith(("0", "1", "2", "3", "4", "5", "6", "7", "8", "9", ".")):
        return int(m.group(1)), m.group(2).strip()
    return None

# Option mark: "(a)", "(a.)", "b)", "b.", "c)A" etc.
OPTION_MARK_RE = re.compile(
    r"\((?:[a-dA-D])\.?\)\s*"          # "(a)" or "(a.)" answer-marked option
    r"|(?<![A-Za-z(0-9])(?:[a-dA-D])[\)\.]\s*"   # "b)" / "b." / "c)A"
)
OPTION_RE = re.compile(
    r"^\(([a-dA-D])\.?\)\s*(.*)$"     # "(a)" / "(a.)" / "(b)text" — answer-marked
    r"|^([a-dA-D])[\)\.]:?\s*(.*)$",  # "b)" / "b." / "c)A"
    re.DOTALL)


def split_option_marks(line: str) -> list[str]:
    """Split a line into chunks each starting with an option mark.

    Handles merged rows like ``b) Two wheel vehicles c) A and B (d) Toutes..``
    without breaking a parenthesised answer mark such as ``(a) A driver``.
    """
    marks = [m.start() for m in OPTION_MARK_RE.finditer(line)]
    if not marks:
        return [line.strip()] if line.strip() else []
    parts = []
    for i, pos in enumerate(marks):
        end = marks[i + 1] if i + 1 < len(marks) else len(line)
        seg = line[pos:end].strip()
        if seg:
            parts.append(seg)
    return parts


def parse_option(seg: str) -> tuple[str, bool, str] | None:
    """Return (letter, is_correct_by_parens, rest_text) or None."""
    m = OPTION_RE.match(seg)
    if not m:
        return None
    if m.group(1):   # parenthesised "(a)" / "(a.)" — the answer-marked option
        letter, rest = m.group(1).lower(), m.group(2).strip()
        return letter, True, rest
    letter, rest = m.group(3).lower(), m.group(4).strip()
    return letter, False, rest


class Question:
    __slots__ = ("number", "langs", "answer", "image", "spans")

    def __init__(self, number: int):
        self.number = number
        self.langs: dict[str, dict] = {"ki": {}, "en": {}, "fr": {}}
        self.answer: str | None = None
        self.image: list[tuple[float, float, float, float]] = []
        self.spans: list[tuple[int, float, float]] = []

    def add(self, lang: str, line: str):
        """Append a raw line to a language branch at parse time."""
        d = self.langs[lang]
        d.setdefault("_lines", []).append(line)

    def finalize(self):
        for lang, d in list(self.langs.items()):
            lines = d.pop("_lines", [])
            text_parts: list[str] = []
            options: OrderedDict[str, str] = OrderedDict()
            cur_opt: str | None = None
            for raw in lines:
                for seg in split_option_marks(raw):
                    parsed = parse_option(seg)
                    if parsed and parsed[1] and self.answer is None:
                        self.answer = parsed[0].upper()
                    if parsed:
                        letter, _correct, rest = parsed
                        cur_opt = letter
                        options[cur_opt] = (options.get(cur_opt, "") + " " + rest).strip()
                    elif cur_opt:
                        options[cur_opt] = (options.get(cur_opt, "") + " " + seg).strip()
                    else:
                        text_parts.append(seg)
            # Trim trailing colon/leading junk in question text
            text = " ".join(text_parts).strip()
            if d.get("text") is None:
                d["text"] = text
                d["optionA"] = options.get("a", "")
                d["optionB"] = options.get("b", "")
                d["optionC"] = options.get("c", "")
                d["optionD"] = options.get("d", "")
                if not d["text"]:
                    del self.langs[lang]

    def extend_span(self, page_num: int, top: float, bottom: float):
        self.spans.append((page_num, top, bottom))

    def to_dict(self) -> dict:
        langs = {
            lang: d
            for lang, d in self.langs.items()
            if d.get("text")
        }
        return {
            "number": self.number,
            "pattern": "A",
            "category": None,
            "image": f"/data/images/q{self.number:04d}.png" if self.image else None,
            "answer": self.answer,
            "langs": langs,
        }


def page_columns(page) -> list[tuple[str, float, float]]:
    """Return [(lang, x0, x1)] for this page's 3 columns.

    Uses the horizontal ruling lines of the header separator if they produce
    three distinct, non-overlapping segments; otherwise falls back to the
    known template boundaries (page size is fixed in this PDF).
    """
    candidates = []
    for ln in page.lines:
        if abs(ln["y0"] - ln["y1"]) < 0.5 and 45 < ln["y0"] < 120:
            candidates.append(ln)
    for row_y in {ln["y0"] for ln in candidates}:
        segs = sorted(
            [(ln["x0"], ln["x1"]) for ln in candidates if abs(ln["y0"] - row_y) < 2],
            key=lambda s: s[0],
        )
        merged: list[tuple[float, float]] = []
        for s in segs:
            if merged and s[0] < merged[-1][1]:
                merged[-1] = (merged[-1][0], max(merged[-1][1], s[1]))
            else:
                merged.append(s)
        if len(merged) == 3:
            return [(COLUMN_LANGS[i], a, b) for i, (a, b) in enumerate(merged)]
    return [(COLUMN_LANGS[i], a, b) for i, (a, b) in enumerate(DEFAULT_COLUMNS)]


def build_lines(words, x0: float, x1: float) -> list[tuple[float, str]]:
    """Cluster words in an x-range into visual lines."""
    ws = [w for w in words if x0 - 3 <= w["x0"] <= x1 + 3]
    if not ws:
        return []
    ws.sort(key=lambda w: (w["top"], w["x0"]))
    buckets: dict[int, list] = OrderedDict()
    for w in ws:
        buckets.setdefault(round(w["top"] / 4) * 4, []).append(w)
    out: list[tuple[float, str]] = []
    for key in sorted(buckets):
        top = min(w["top"] for w in buckets[key])
        text = " ".join(w["text"] for w in sorted(buckets[key], key=lambda z: z["x0"]))
        out.append((top, text))
    return out


def main():
    ap = argparse.ArgumentParser(description="Parse APAFORME DS provisional-tests PDF (3-column table)")
    ap.add_argument("pdf", help="Path to the PDF file")
    ap.add_argument("--out", default="data", help="Output directory (default: data)")
    ap.add_argument("--sample", type=int, default=0,
                    help="Debug: only process first N pages and print column text")
    ap.add_argument("--images-only", action="store_true", help="Only extract/crop images")
    ap.add_argument("--answers", default=None,
                    help="CSV with columns number,answer (A-D) to fill missing answers; "
                         "typically the edited data/unanswered.csv")
    args = ap.parse_args()

    csv_answers: dict[int, str] = {}
    if args.answers:
        import csv as _csv
        with open(args.answers, encoding="utf-8", newline="") as f:
            rows = list(_csv.DictReader(f))
        for row in rows:
            if "number" in row and row.get("answer"):
                letter = str(row.get("answer") or "").strip().upper()
                if letter in ("A", "B", "C", "D"):
                    csv_answers[int(row["number"])] = letter
        print("Loaded %d manual answers from %s" % (len(csv_answers), args.answers))

    pdf_path = Path(args.pdf)
    if not pdf_path.exists():
        print(f"PDF not found: {pdf_path}")
        sys.exit(1)

    out_dir = Path(args.out)
    img_dir = out_dir / "images"
    img_dir.mkdir(parents=True, exist_ok=True)

    questions: OrderedDict[int, Question] = OrderedDict()

    with pdfplumber.open(str(pdf_path)) as pdf:
        pages = pdf.pages[: args.sample] if args.sample else pdf.pages
        total = len(pdf.pages)
        print(f"PDF pages: {total} (parsing {len(pages)})")

        last_per_col = [None, None, None]
        for page in pages:
            first_per_col_page = [None, None, None]
            words = page.extract_words()
            cols = page_columns(page)
            for ci, (lang, x0, x1) in enumerate(cols):
                if args.images_only:
                    break
                col_last = last_per_col[ci]
                for top, line in build_lines(words, x0, x1):
                    text = line.strip()
                    low = text.lower()
                    if low in HEADER_WORDS or low == "restricted" or not low:
                        continue
                    start = is_question_start(text)
                    if start:
                        n, rest = start
                        if not rest:
                            continue  # bare number (cell/page fragment), no question
                        # Within a page a column's numbers strictly ascend; a
                        # smaller number after a larger one is a stray fragment.
                        page_first = first_per_col_page[ci]
                        if page_first is not None and n <= page_first:
                            continue
                        first_per_col_page[ci] = n
                        col_last = n
                        q = questions.setdefault(n, Question(n))
                        q.extend_span(page.page_number, top, top + 14)
                        q.add(lang, rest)
                    else:
                        # continuation line -> attach to this column's question
                        if col_last is not None and col_last in questions:
                            q = questions[col_last]
                            q.add(lang, text)
                            q.extend_span(page.page_number, top, top + 14)
                last_per_col[ci] = col_last

            # ---- attach + crop images to owning question rows on this page ----
            for img in getattr(page, "images", []) or []:
                x0i, y0i = img["x0"], img["top"]
                x1i, y1i = img["x1"], img["bottom"]
                if x1i <= x0i or y1i <= y0i:
                    continue
                yc = (y0i + y1i) / 2
                best = None
                for qn, q in questions.items():
                    page_spans = [s for s in q.spans if s[0] == page.page_number]
                    if not page_spans:
                        continue
                    ymin = min(s[1] for s in page_spans)
                    ymax = max(s[2] for s in page_spans)
                    if ymin - 2 <= yc <= ymax + 2:
                        best = qn
                        break
                if best is None:
                    print(f"  [warn] p{page.page_number} image at y={yc:.0f} has no question row")
                    continue
                q = questions[best]
                if len(q.image) >= 2:
                    print(f"  [warn] q{best} already has 2+ images; skipping extra p{page.page_number}")
                    continue
                q.image.append((x0i, y0i, x1i, y1i))
                # crop & save
                crop = page.crop(
                    (max(0, x0i - 4), max(0, y0i - 4),
                     min(page.width, x1i + 4), min(page.height, y1i + 4))
                )
                suffix = f"_{len(q.image)}" if len(q.image) > 1 else ""
                dest = img_dir / f"q{best:04d}{suffix}.png"
                try:
                    crop.to_image(resolution=150).save(str(dest))
                except Exception as e:  # noqa: BLE001
                    print(f"  [warn] crop save failed q{best}: {e}")

        # finalize all questions (persist spans are done; finalize text now)
        for q in questions.values():
            if q.number in csv_answers:
                q.answer = csv_answers[q.number]
            q.finalize()

    # ----- write JSON ------------------------------------------------------
    out_json = out_dir / "questions.json"
    items = [q.to_dict() for q in questions.values() if q.langs]
    data = {
        "meta": {
            "source": str(pdf_path.name),
            "pages": total,
            "questions_parsed": len(questions),
            "questions_saved": len(items),
            "images": sum(1 for q in items if q["image"]),
        },
        "questions": items,
    }
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

    counts = {"en": 0, "fr": 0, "ki": 0}
    answers = 0
    for q in items:
        for lang in q["langs"]:
            counts[lang] += 1
        if q.get("answer"):
            answers += 1
    print("Wrote %d questions -> %s" % (len(items), out_json))
    print("Per-language texts: %s" % counts)
    print("Answers detected: %d / %d" % (answers, len(items)))
    print("Questions with images: %d" % data["meta"]["images"])

    unanswered = [q for q in items if not q.get("answer")]
    if unanswered:
        print("Questions WITHOUT detected answer: %s" %
              ",".join(str(q["number"]) for q in unanswered))
        csv_path = out_dir / "unanswered.csv"
        with open(csv_path, "w", encoding="utf-8", newline="") as f:
            import csv
            w = csv.writer(f)
            w.writerow(["number", "image", "ki", "en", "fr"])
            for q in unanswered:
                w.writerow([
                    q["number"], q["image"] or "",
                    q["langs"].get("ki", {}).get("text", ""),
                    q["langs"].get("en", {}).get("text", ""),
                    q["langs"].get("fr", {}).get("text", ""),
                ])
        print("Wrote unanswered list -> %s" % csv_path)

    # ----- sample/debug dump ----------------------------------------------
    if args.sample:
        print("\n===== SAMPLE (column-aware) =====")
        for q in list(questions.values())[:8]:
            print(f"\nQ{q.number} answer={q.answer} image={'yes' if q.image else '-'}")
            for lang, d in q.langs.items():
                if not d.get("text"):
                    continue
                print(f"  [{lang}] {d['text'][:80]}")
                for k in ("optionA", "optionB", "optionC", "optionD"):
                    if d.get(k):
                        print(f"        {k[-1]}) {d[k][:70]}")


if __name__ == "__main__":
    main()