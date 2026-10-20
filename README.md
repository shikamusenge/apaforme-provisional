# Provisiona — APAFORME DS Provisional Driving Test App

Dynamic, extensible, trilingual (Kinyarwanda / English / French) MCQ exam app
for the APAFORME DS provisional driving test. Image-based questions, admin candidate
registration, a **station-based (PC) login** flow where the admin assigns
each candidate to a specific PC before the exam starts, and a public
**lessons** area with theory material (text / images / video) and practice
quizzes built from the question bank.

## Stack

- **Client** — React 18 + Vite + Tailwind (client/)
- **Server** — Node 20+ + Express + Socket.IO + Prisma (server/)
- **Database** — SQLite (dev default) or MySQL (production)

## Quick start

```bash
# 1. install all deps (root workspaces)
npm install

# 2. create & seed the database (creates server/prisma/dev.db + admin account)
npm run db:migrate -w server    # runs prisma migrate dev + seed
# or:  npm run db:push -w server

# 3. run both apps
npm run dev
```

- Client: http://localhost:5180 (home `/`, stations: `/pc`, lessons: `/lessons`, portal: `/portal`, admin: `/admin`)
- Server API: http://localhost:4100
- Prisma Studio: `npm run db:studio`

Default admin (from `server/.env`): username `admin`, password `admin123`.
Change both before real use.

## Exam station (PC) flow

1. Admin registers candidates and registers PCs (codes like `PC-01`).
2. Admin assigns a candidate to a PC (Dashboard → station card → **Assign**).
3. The student on that PC opens the app, enters the station code, sees their
   name/photo and presses **Start Exam**.
4. Countdown runs; candidates can switch Kinyarwanda/English/French **live**
   during the exam. Submission (manual or auto on timeout) is graded instantly.
5. Admin sees the whole hall live: free / in-progress / finished per PC.

Candidates may **retake any active exam while they stay assigned** to the
station — every attempt is stored as its own session/result (history preserved);
in-progress attempts are resumed instead of duplicated. When assigning, the admin
can cap this per candidate (dashboard → station card → **Assign**): set the
**attempts allowed** and/or an exam **duration override (minutes)**. The attempt
budget belongs to the **assignment**, so re-assigning the candidate (even to the
same PC, via the **Assign** button on a busy card) resets the counter and applies
the new rules; a duration override replaces the exam's own timer for that
candidate, and both are enforced server-side (including the auto-submit
deadline). Re-assigning a candidate to the same PC is no longer a no-op — it
refreshes the rules. Deleting an exam/candidate/PC cleans up its sessions,
answers and results automatically.

Results are reviewed from **Exams → Results → Details**: a full per-attempt
breakdown with each question (image, trilingual text + options, the student's
answer vs the correct answer, and pass/fail summary) in any of the three
languages. The exam screen itself starts in the candidate's preferred language,
renders question text and options in the language selected live during the test,
and follows the official written-exam protocol layout.

## Parsing the official PDF

```bash
python -m pip install pdfplumber pillow
python scripts/pdf_extractor.py "C:\Users\ud\Downloads\TABLE OF QUESTIONS CORRECT V_2X.pdf"
```

This writes `data/questions.json` and `data/images/`. Then import into the DB:

```bash
# places images under server/uploads/questions and upserts every question
npm run db:import -w server
```

> The extractor is heuristic — run `--sample 20` first to verify the parsing
> of the first pages, then adjust `scripts/pdf_extractor.py` if the source
> layout differs (side-by-side columns, exact mark of the correct answer...).

The current bank: **400 questions**, trilingual, 98 with extracted sign images.
The source PDF does not mark answers for a handful of questions (324-358, 384,
388, 394) — those are imported with a `null` answer, listed in
`data/unanswered.csv`, and **excluded from exam question sampling** until an
answer is added. In the admin **Questions** screen everything is editable per
question — number, PDF code, category, answer letter, all three language texts
and options, plus the image (upload a replacement or remove it; uploads are
stored under `server/uploads/questions` and served at `/uploads/questions`).
**Each option (A–D) can carry its own image** as well — an option may be text,
an image, or both (an option with neither is rejected on save). The exam screen
and the admin review panel render option images next to the option text.
Import summaries:

```bash
# add a missing answer afterwards, then re-import (upserts, never duplicates):
python scripts/pdf_extractor.py --answers data/unanswered_filled.csv ...
npm run db:import -w server
```

## Lessons (theory material)

`http://localhost:5180/lessons` is a public, trilingual study area — no exam
station login needed. Each lesson is authored in the admin under **Lessons**
(`/admin/lessons`) and made of:

- **Details** — title + summary per language (Kinyarwanda / English / French),
  slug, category, sort order, publish state (drafts stay hidden from the public
  API) and an optional cover image.
- **Content blocks** — ordered sections; each block has per-language heading and
  text plus an optional **image** and **video**. Video can be an uploaded file
  (mp4/webm/ogg/mov, up to 200 MB, stored under `server/uploads/lessons`) or a
  link — YouTube/Vimeo links are embedded, direct file links play inline.
- **Practice quiz** — questions picked straight from the question bank (search,
  add, reorder). Answers are checked instantly on the public page (correct
  option highlighted, running score at the end); nothing is graded or stored.

Media uploaded from the editor lives under `/uploads/lessons` and is deleted
automatically when it is replaced, dropped from a lesson, or the lesson itself
is deleted. `npm run db:seed -w server` seeds a demo lesson ("road-signs", 2
blocks, 5 bank questions) so `/lessons` is not empty on a fresh install.

Public endpoints (no auth): `GET /api/lessons?lang=EN` and
`GET /api/lessons/:slug?lang=KI`. Admin endpoints live under
`/api/admin/lessons` (CRUD, `PUT /:id/blocks`, `PUT /:id/quiz`,
`POST /asset` for image/video uploads).

## Switching to MySQL

```bash
docker compose up -d          # MySQL 8 (see docker-compose.yml)
```

Then edit `server/.env`:

```
DATABASE_URL="mysql://prov:provpass@localhost:3306/app_provisiona"
```

And run the migrations again:

```bash
npm run db:migrate -w server
```

## Scripts (root)

| Command | Description |
|---|---|
| `npm run dev` | Run client + server together |
| `npm run db:seed -w server` | Create admin + sample exam + demo lesson |
| `npm run db:import -w server` | Import `data/questions.json` into DB |
| `npm run extract:pdf` | Run the PDF parser |

## Project layout

```
client/src/pages/         Admin panel + PC (student) screens
server/src/routes/        Express API (auth, candidates, PCs, questions, exams, lessons)
server/prisma/schema.prisma
scripts/pdf_extractor.py  PDF -> questions.json (+ image crops)
data/                     parsed output (gitignored except sample)
```