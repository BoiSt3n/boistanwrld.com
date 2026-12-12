# Backend v2 design (approved 13 Dec 2026)

Replace the Fastify/Railway backend with Supabase + Vercel functions + Resend. The frontend design stays.

## First release
- Locked-down database; admin page at /admin for letters (write, preview, draft, publish, schedule,
  feature, archive, delete with confirmation, categories, tags, JSON/Markdown export).
- One subscriber list with preferences (letters, music, shows, general; city, country),
  double opt-in, unsubscribe, list and CSV export.
- Letters section on the site reads from the database. Privacy and terms pages return.

## Rules
- Public sign-up off; only accounts in `admins` can write. Visitors never query tables directly.
- Rate limit, validate, honeypot. Letters render as text. Secrets only in Vercel env.
- Letter number assigned on first publish/schedule, never reused. 1-200 keep their ids.
- Scheduled letters appear when `publish_at <= now()`; no timer job.
- Old backend is removed only after go-live, asking before each deletion.

## Approaches
A (chosen): fresh, smaller backend. B: extend Fastify (reuses code, keeps ~50 mostly unused tables).
