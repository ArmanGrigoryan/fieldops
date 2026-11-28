# PROJECT_STATUS – 20 FieldOps

**Status:** complete except the limitations below.

## Links
- Repo: https://github.com/ArmanGrigoryan/fieldops (branch `main`)
- Live demo: https://fieldops-six-omega.vercel.app (Vercel Hobby + Neon free Postgres)
- Demo logins (fake, password `demo1234`): `owner@fieldops.demo`, `dispatch@fieldops.demo`, `tech1@fieldops.demo` (Ilse), `tech2@…` (Omar), `tech3@…` (Pieter)

## Architecture
Same foundation as 01-19, new domain: ServiceType (duration, checklist template), Technician (skills, linked login), Job (token, site address, description, status, technician, appointment window, completion summary), JobTask, JobNote, JobPhoto (bytes in Postgres), JobEvent (history), ActivityLog. Pure rules in `src/lib/rules.ts` (state machine, action gates, validation, checklist parsing, Brussels wall-time conversion with DST gap detection, overlap, overdue, photo sniffing, statistics); `src/lib/fieldops.ts` is the service layer (per-technician advisory lock, status-guarded updates, technician-scoped actions). DB constraints: exclusion constraint on (technician, tsrange) for active jobs, CHECKs for schedule completeness, window order, completed-needs-summary, service duration, photo size.

## Privacy and location, honestly
No GPS, no location fields, no maps. Status changes are manual buttons. The customer page shows no notes, photos or technician identity beyond a first name. The privacy notice is a placeholder. Photos are private to signed-in staff and technicians (the route returns 401 otherwise).

## Offline, honestly
Not an offline app: it needs a connection to save. Only an unsent note draft is kept on the device (localStorage) and survives a reload; an offline banner says so and sending is blocked while offline.

## Verified (actually run)
- `npx vitest run`: 32 passed (13 rules incl. Brussels time conversion across winter/summer, the DST gap, overlap and overdue boundaries, photo sniffing; 19 integration: checklist copied from the service, validation, windows and history, Brussels input parsing, overlap refused but back-to-back allowed, 5 simultaneous bookings of one slot -> exactly 1, the database exclusion constraint itself refusing an overlap, cancel frees the slot, full workflow with WRONG_TECH and no-skipping, TASKS_OPEN, checklist/notes/photo gates, photo limit under 5 simultaneous uploads, fake images refused, customer view hides notes and photos, statistics, setup validation, new checklists for new jobs only).
- Playwright e2e locally: 8 passed (EN/NL/FR + SEO + 404; login guards and role redirects; customer request and progress page; dispatcher scheduling and a refused overlap; technician on a 390px phone: note draft surviving a reload, on my way, arrived, completion refused with open tasks, fake photo refused, real photo stored, checklist, complete; customer sees summary and 4 of 4 with no notes or photos; photo route 200 for staff and 401 anonymously; dashboard and schedule; owner adds a service with checklist and a technician).
- Playwright e2e against the production URL: 8 passed (all in one run).
- `npm run build`, `npx tsc --noEmit`, `npx eslint src prisma` clean; `node scripts/check-i18n.mjs` ok (175 keys per language).

## Known limitations
- Polling (5-20 s) instead of WebSockets; no real offline sync; photos stored in the database (small only); no payments, invoices, SMS or email; no maps or routing; technician logins come from the seed.
- Accessibility audit / Lighthouse not run; layouts not screenshot-reviewed.
- Demo and production share one Neon database; `npx prisma db seed` resets it.

## Next action
All 20 projects built; final report and tracker.
