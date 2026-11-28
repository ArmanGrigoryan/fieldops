# FieldOps

A demo field-service and workforce operations system: customers request a visit and follow it on a private progress page, dispatchers schedule technicians without double-booking, and technicians use a mobile view with a checklist, notes, optional photos and a completion summary.

All businesses and data are fictional. Nothing is charged and no email is sent. **Nobody is tracked:** there is no GPS and no location is stored. Technicians press "I'm on my way" and "I've arrived" by hand, and the site is just an address typed by the customer.

## Features

**Customer**
- Request form (EN/NL/FR): name, email, service, site address, description of the problem. Only that data is stored, and the form says so.
- Private progress page (`/{lang}/track/{token}`): status steps, the appointment window (explained as a plan, not a promise), the technician's first name, checklist progress ("3 of 4 tasks done"), the completion summary and a history. Notes, photos and locations are never shown here. It refreshes itself every few seconds.
- SEO: only the home and privacy pages are indexed; progress, technician, admin and login are `noindex` and disallowed in `robots.txt`.

**Dispatcher and admin (`/{lang}/admin`, roles OWNER / STAFF)**
- Dashboard: open jobs, waiting for a date, appointments today, overdue, completed, completion rate, technician workload.
- Jobs: filter by status, create a phone request, detail page with schedule/reschedule (Brussels time), cancel with a reason, checklist progress, notes, photos (private route) and full history.
- Schedule: planned and running appointments grouped by technician.
- Owner only: technicians (skills, active), services (planned duration and checklist template), activity log.

**Technician (`/{lang}/tech`, role TECH, built for a phone)**
- Own visits only. Buttons: on my way → arrived → tick the checklist → optional photos (JPEG/PNG/WebP, up to 600 KB, max 3) → summary → complete.
- Notes: an unsent note draft is kept on the device (localStorage) and survives a reload or a lost connection; it is cleared once the server confirmed the note.
- **Offline, honestly:** the app needs a connection to save anything. The only offline feature is that note draft; while offline a banner says so and sending is blocked. Nothing else is queued or synced, because that cannot be made reliable in a demo.

## Rules (tested)
- Workflow: REQUESTED → SCHEDULED → EN_ROUTE → ON_SITE → COMPLETED, or CANCELLED until arrival. No skipping, no going back; the status change is guarded in SQL, so two simultaneous taps give one success.
- One technician cannot hold two overlapping appointments: a per-technician lock plus an overlap check, with a PostgreSQL exclusion constraint as a backstop (5 dispatchers booking one slot at once → exactly 1 wins). Back-to-back is fine; cancelling frees the slot.
- Completing needs every checklist task done and a written summary. Ticks, notes and photos belong to the visit (on site) and only the assigned technician can make them.
- Photos are accepted by content (magic bytes), not by file name or browser type; the 3-photo limit holds under 5 simultaneous uploads. They are only served to signed-in users.
- New checklists apply to new jobs only. A technician with open appointments cannot be deactivated.

## Stack
Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · PostgreSQL + Prisma 7 · Auth.js v5 · Zod · Vitest · Playwright. Dictionary i18n with a key-parity check.

## Run locally
```bash
npm install
cp .env.example .env        # fill in DATABASE_URL, DIRECT_URL, AUTH_SECRET
npx prisma migrate deploy
npx prisma db seed          # demo data; also resets it
npm run dev
```
Demo logins (fake, password `demo1234`): `owner@fieldops.demo`, `dispatch@fieldops.demo`, `tech1@fieldops.demo` (Ilse), `tech2@…` (Omar), `tech3@…` (Pieter).

## Tests
```bash
npx vitest run              # 13 rule unit tests + 19 integration tests (use the configured database)
npm run build && npx playwright test
BASE_URL=https://your-deployment.vercel.app npx playwright test
node scripts/check-i18n.mjs
```

## Deploy
Vercel (Hobby) + Neon (free Postgres). Set `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `AUTH_TRUST_HOST=true`, `NEXT_PUBLIC_SITE_URL`.

## Limitations
Polling instead of WebSockets; no real offline sync (only the note draft); photos live in the database (small images only, no object storage); no maps, routing or geocoding; no SMS/email/push; no payments or invoices; technician logins are created by seed, not in the UI.
