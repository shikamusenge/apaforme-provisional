# Plan: Student Online Portal — register / login / pay for course & exam trials

## Confirmed decisions
- **Payments**: provider-agnostic `Payment` model with three providers — real **MTN MoMo + Airtel Money** (API code written now, enabled when credentials arrive via env), a **MOCK** demo gateway (instant simulate success/fail), and **MANUAL** (student submits reference, admin approves in admin panel).
- **Course purchase** unlocks the online lesson material + practice quiz in the portal. **Exam trials are sold separately** (packs of 1–10 attempts, per-exam price set by admin).
- Purchased trials are used **at the station PC kiosk** (existing `/pc` flow); a purchase credits the candidate.
- Credentials: **phone + password** (candidates gain `phone` unique + `passwordHash`).

## 1. Schema (`server/prisma/schema.prisma` → `prisma db push` + `generate`)
- `Candidate`: `+ phone String? @unique`, `+ passwordHash String?`, `+ purchasedTrials Int @default(0)` (persisted across re-assignments), relations `payments Payment[]`, `courseAccess CourseAccess[]`.
- `Course`: `+ priceRwf Int?` (null = free/not for sale). `Exam`: `+ priceRwf Int?` (price **per trial**; null = not sellable).
- New `Payment`: `id, candidateId→Candidate (Cascade), kind "COURSE"|"TRIALS", courseId?, examId?, trials Int, amount Int (RWF), provider "MOMO_MTN"|"MOMO_AIRTEL"|"MOCK"|"MANUAL", status "PENDING"|"SUCCESS"|"FAILED"|"CANCELLED", providerRef? @unique, phoneNumber?, note? (manual reference), paidAt?, createdAt/updatedAt`.
- New `CourseAccess`: `id, courseId, candidateId, paymentId?, createdAt`, `@@unique([courseId, candidateId])`.

## 2. Payment gateway lib (`server/src/lib/payments/`)
- `types.ts`: `PaymentProvider { initiate(input): Promise<{providerRef, checkoutPayload}>; getStatus(ref): Promise<'PENDING'|'SUCCESS'|'FAILED'> }`.
- `mock.ts`: returns ref immediately; status driven by the simulate endpoint.
- `momoMtn.ts`: MTN MoMo Collections — `POST /collection/v1_0/requesttoPay` (X-Reference-Id, X-Target-Environment, Ocp-Apim-Subscription-Key), status via `GET /collection/v1_0/tx/{ref}`.
- `momoAirtel.ts`: Airtel Money `POST /standard/v1/payments` with OAuth token (`/auth/oauth2/token`).
- `index.ts`: factory keyed by provider; real providers throw `503 Not configured` when env creds missing → portal falls back to showing mock/manual.
- `server/src/config.ts`: `PAYMENT_MODE`, `MOMO_SUBSCRIPTION_KEY/API_KEY/TARGET_ENV`, `MOMO_CALLBACK_URL` (= `PUBLIC_BASE_URL` + webhook path), `AIRTEL_CLIENT_ID/SECRET`, `PAYMENT_CURRENCY=RWF`.
- Webhook route (optional, MVP: polling): `POST /api/payments/callback/:ref` (no auth, provider signatures noted) — MTN/Airtel confirm → fulfil.

## 3. Student API (`server/src/routes/studentRoutes.ts`, mounted `/api/student`)
- Auth: JWT `role:'student'` (`expiresIn 7d`), `studentAuth` middleware (mirrors `requireAdmin`); `studentOf(req)` returns the `Candidate`.
- `POST /register` `{phone, password, firstName, lastName, nationalId, preferredLang}` → creates Candidate (`status ACTIVE`, no PC), returns token. `nationalId`/`phone` uniqueness errors → 409.
- `POST /login` `{phone, password}` (bcrypt) → token; `GET /me`.
- Course content (DTO mirrors `learningRoutes`, identity = student):
  - `GET /courses` — PUBLISHED courses + title/summary + `priceRwf` + `hasAccess` + lesson/exam counts.
  - `GET /course/:slug` — lessons list + per-lesson progress (access required for full detail; previews lesson titles otherwise).
  - `GET /course/lesson/:slug` — blocks (multi-image captions) + practice quiz + progress; **403 unless `CourseAccess`** (or course free).
  - `POST /course/lesson/:slug/read`, `POST /course/lesson/:slug/answer`, `POST /course/lesson/:slug/reset` — mirror learningRoutes answers.
- Shop & payments:
  - `GET /shop` — purchasable courses (`priceRwf != null`) + purchasable ACTIVE exams (with course title).
  - `POST /checkout` `{kind:'COURSE'|'TRIALS', courseId?, examId?, trials?:1-10, provider, phoneNumber?, note?}` → creates `Payment` (PENDING, amount = price × trials) → `provider.initiate()` → returns `{paymentId, provider, checkout}`.
  - `GET /payments` — student's history. `GET /payments/:id` — if PENDING + momo → refresh from gateway; on SUCCESS → **fulfil once** (idempotent): COURSE → upsert `CourseAccess`; TRIALS → `purchasedTrials += trials`.
  - `POST /payments/:id/simulate` `{outcome:'SUCCESS'|'FAILED'}` — MOCK only.
- Fulfilment helper `lib/payments/fulfil.ts` shared by poll + webhook + admin approve (guarded so a payment fulfils exactly once).

## 4. Kiosk attempt hook (`server/src/routes/pcRoutes.ts:199-227`)
- Compute `withinAdminBudget = maxTrials == null || attemptsMade < maxTrials`.
- If `!withinAdminBudget && purchasedTrials <= 0` → existing 403 wording extended ("…or buy more trials in the student portal").
- If `!withinAdminBudget` → fund from purchase: check `purchasedTrials > 0`, and **after the session row is created** decrement `purchasedTrials` (resume path is exempt). Duration window (`assignedAt + durationMinutes`, L219-227) applies **only to admin-funded attempts** — purchased attempts aren't blocked by the assignment window.

## 5. Admin side
- `courseSchema`/`examSchema` + `priceRwf Int?` (routes: `courseRoutes.ts`, `examRoutes.ts`); price inputs in `AdminCourses.tsx` and `AdminExams.tsx`.
- New `server/src/routes/paymentRoutes.ts` → `/api/admin/payments`: `GET /` (filter by status), `POST /:id/approve`, `POST /:id/reject` (approve runs fulfilment).
- New admin page `AdminPayments.tsx` (tab in `AdminLayout`): table (date, student phone/name, kind, exam/course, amount, provider, status, note), approve/reject buttons for PENDING, i18n `admin.payments.*`.
- `candidateRoutes.ts`: create/update accept optional `phone` + `password` (bcrypt, shown as "set password" field) so admin can also provision portal accounts.

## 6. Client portal (new `/portal/*` routes in `App.tsx`)
- `localStorage studentToken` + `api.student*` wrappers in `api/client.ts` (401 clears token); types in `api/types.ts`.
- Pages (`client/src/pages/portal/`):
  - `PortalLogin`, `PortalRegister` (phone, password, name, national ID, language) — public, redirect to `/portal` when tokened.
  - `PortalDashboard` — my course card(s) with access badge + continue, "Buy course", "Buy exam trials", recent payments.
  - `PortalCourse` — lesson list with progress (like `LearnCourse`).
  - `PortalLesson` — **extract the block-by-block presenter from `LearnLesson.tsx` into `components/LessonPresenter.tsx`** (header/sub-header stepper + slide + mark-read + prev/next) so the PC page and portal share one implementation; `LearnLesson` keeps quiz/progress tabs wired to pc APIs, `PortalLesson` wires student APIs.
  - `PortalShop` — cards: courses with price + Buy; exams with per-trial price + quantity picker; provider choice (MoMo MTN / MoMo Airtel / Mock demo / Manual — "send to till 12345 & enter reference").
  - `PortalCheckout` — payment status page: PENDING → poll `GET /payments/:id` every 3s (+ mock "Simulate success/failure" buttons); SUCCESS → redirect to course/lessons-remaining; FAILED → retry.
  - `PortalPayments` — history table.
- i18n: `portal.*` (EN/FR/KI) + `admin.payments.*` keys.

## 7. Verification
1. `npx tsc --noEmit` (server), `npm run build -w client`.
2. Live script (temp dir, mock/manual paths): register → login → `GET /courses` shows prices → mock-buy course → lesson content 200; second account without purchase → 403. Trials: mock-buy 2 trials → `purchasedTrials=2` → admin assigns PC with `maxTrials=1` → 1st attempt ok, 2nd uses purchase (decrement), 3rd 403; assignment window expiry doesn't block purchased attempt. Manual payment → admin approve → fulfilment applied once; reject → no fulfilment.
3. MoMo providers: verify they fail gracefully (`503 Not configured`) without env creds.

## Out of scope (unless requested)
- Course-access expiry/subscriptions (access is lifetime), refunds, SMS/OTP, real MoMo/Airtel credentials (user supplies env later), online exam runner.

---

## Status (implementation complete)

Everything in §1–§7 is implemented and verified:

- **Server**: schema pushed (`npx prisma db push`), `lib/payments/` gateways, `studentRoutes.ts`, `paymentRoutes.ts` (admin), `paymentCallback.ts`, purchased-trials hook in `pcRoutes.ts`, `priceRwf` on courses/exams, `phone`/`password` on candidates. `npx tsc --noEmit` clean.
- **Client**: `api/student.ts`, `components/{PortalGuard,PortalHeader,LessonPresenter}.tsx`, all 8 `pages/portal/*`, `pages/AdminPayments.tsx` + nav/route, price inputs (courses/exams), phone/password fields (candidates), ~115 new i18n keys in EN/FR/KI. `npm run build -w client` clean.
- **Verified live**: `smoke_portal.mjs` ALL PASS (register/login/lock/checkout/simulate/idempotence), `smoke_kiosk.mjs` ALL PASS (purchased-trial consumption + 403 message), `smoke_adminpay.mjs` (manual approve/reject, 409s, DTO shapes, status filter).
- **Still open** (untested): a hands-on browser walkthrough of the portal pages; real MoMo/Airtel credentials remain unset (intentional `503`).

Next workstream (paused): seed 7 trilingual gazette lessons + `road-law` course (`server/src/seedLessons.ts`, content drafted in the session notes).
