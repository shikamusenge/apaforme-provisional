# Provisiona — RNP Provisional Driving Test App

Dynamic, extensible, trilingual (Kinyarwanda / English / French) MCQ exam app
for the RNP provisional driving test. Image-based questions, admin candidate
registration, and a **station-based (PC) login** flow where the admin assigns
each candidate to a specific PC before the exam starts.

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

- Client: http://localhost:5180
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
in-progress attempts are resumed instead of duplicated. Re-assigning a candidate
to the same PC is a no-op, and deleting an exam/candidate/PC cleans up its
sessions, answers and results automatically.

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
answer is added. Import summaries:

```bash
# add a missing answer afterwards, then re-import (upserts, never duplicates):
python scripts/pdf_extractor.py --answers data/unanswered_filled.csv ...
npm run db:import -w server
```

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
| `npm run db:seed -w server` | Create admin + sample exam |
| `npm run db:import -w server` | Import `data/questions.json` into DB |
| `npm run extract:pdf` | Run the PDF parser |

## Project layout

```
client/src/pages/         Admin panel + PC (student) screens
server/src/routes/        Express API (auth, candidates, PCs, questions, exams)
server/prisma/schema.prisma
scripts/pdf_extractor.py  PDF -> questions.json (+ image crops)
data/                     parsed output (gitignored except sample)
```