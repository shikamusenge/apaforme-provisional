# PLAN — Provisiona home page (advert + links)

Status: **implemented** (`client/src/pages/Home.tsx`, `App.tsx` `/` route,
43 `home.*` keys × 3 languages, `PCExam` login link → `/pc`, README line 30).
Verified: `npm run build -w client` green, i18n coverage 408/408 keys × 3,
dev server serves `/` and `/pc`. Remaining: visual check in a browser.

## Goal
Replace the `/` → `/pc` redirect with a real public home page that
**advertises Provisiona** (hero + promo/feature sections) and links out.

Decisions taken with the user:
- Lives in **this repo** (React client), not in the Apaforme Laravel app.
- Focus: **Provisiona hero**, plus an Apaforme promo block.
- Links: Provisiona sections (`/pc`, `/lessons`, `/portal`) **and** the
  external site **https://apaformeds.com** only (no `ams.apaformeds.com`
  button, no contact/social links — user selected only apaformeds.com).
- "advart" = **advertisement / promo content** (hero + promo bands).

## Files

### 1. New `client/src/pages/Home.tsx` (single page, no API calls)
Static, fast, responsive; reuses existing tokens (`card`, `btn-*`,
`brand-*`, `bg-slate-900` headers as in `Lessons.tsx`).

Sections (top → bottom):
1. **Header** — brand mark + wordmark, nav links (Exam station, Lessons,
   Student portal, Admin), `LanguageSwitcher dark`.
2. **Hero** — headline/sub-copy, three CTAs:
   - primary `→ /pc` (Start at the exam station)
   - secondary `→ /lessons` (Browse lessons)
   - secondary `→ /portal` (Student portal)
   right-hand promo card (badge + key stats copy, e.g. trilingual, image
   questions, station-based flow).
3. **Advert band** — 1–2 promo/announcement strips (brand-coloured banner
   with title/copy/CTA), i.e. the "ad" slots. Content is static copy from
   i18n (no admin backend in this scope).
4. **Feature grid** — 6 `card`s: station-based PC exam, trilingual theory
   lessons, image-based question bank, practice quizzes, student portal
   with course/trial payments, admin dashboard (candidates, PCs, exams).
5. **Apaforme block** — card promoting the partner site:
   `<a href="https://apaformeds.com" target="_blank" rel="noopener noreferrer">`
   with its own CTA button (external link style: `btn-secondary`).
6. **Footer** — quick links: `/pc`, `/lessons`, `/learn`, `/portal`,
   `/admin/login`, https://apaformeds.com + language note.

No new components unless the page exceeds ~250 lines (then extract
`components/HomeSection.tsx`).

### 2. `client/src/App.tsx`
```tsx
- <Route path="/" element={<Navigate to="/pc" replace />} />
+ <Route path="/" element={<Home />} />
```
Import `Home`. `path="*"` catch-all already routes to `/`, so unknown URLs
land on the home page (acceptable; `/pc` stays reachable from CTAs).

### 3. `client/src/i18n.tsx` — new `home.*` keys in **all 3 dicts**
(en block ends before `'fr: {'`, fr before `'ki: {'`, ki before final `};`).

Keys (~30): `home.nav.station`, `home.nav.lessons`, `home.nav.portal`,
`home.nav.admin`, `home.hero.title`, `home.hero.lead`, `home.hero.badge`,
`home.hero.ctaStation`, `home.hero.ctaLessons`, `home.hero.ctaPortal`,
`home.promo.title`, `home.promo.copy`, `home.promo.cta`,
`home.features.title`, `home.features.station`, `home.features.stationDesc`,
`home.features.trilingual`, `home.features.trilingualDesc`,
`home.features.bank`, `home.features.bankDesc`, `home.features.practice`,
`home.features.practiceDesc`, `home.features.portal`,
`home.features.portalDesc`, `home.features.admin`, `home.features.adminDesc`,
`home.partner.title`, `home.partner.copy`, `home.partner.cta`,
`home.footer.tagline`, `home.footer.partner`.

Copy drafted in EN, translated FR/KI (same register as existing
`lesson.*` / `portal.*` keys).

## Out of scope
Editing the Apaforme Laravel app, CMS/admin-managed banners, contact/social
links, `ams.apaformeds.com` deep links, analytics.

## Verification
1. `npm run build -w client` (root) — must pass `tsc -b` + vite build.
2. i18n coverage check: every `t('…')` literal in `client/src` exists 3×
   in `i18n.tsx` (reuse the PowerShell scan from the portal session).
3. Dev server check: `http://localhost:5180/` renders the hero (not a
   redirect), `/pc`, `/lessons`, `/portal` CTAs work, language switch
   changes all copy, external link opens apaformeds.com in a new tab,
   mobile viewport (~375px) does not overflow.
