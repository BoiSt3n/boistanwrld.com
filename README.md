# BOI ST#N Official Website (boistanwrld.com)

The website for BOI ST#N, an Afrobeats/Afro Soul artist: a single-page site with six sections (Music, Gallery, Videos, Shows, Letters & Journal, About), a `/book` page, and an `/admin` area where everything on the site is edited.

## Structure

```
├── Frontend/     # The site and /admin: vanilla HTML, CSS and ES-module JavaScript, no build step
├── api/          # Vercel functions (letters, signup, mailings, booking, analytics, monthly stats reminder)
├── supabase/     # Database migrations (numbered, applied to Supabase by hand)
├── tests/        # Function tests
├── docs/         # Design notes and plans
└── .agent/       # Brand rules for coding assistants
```

## Hosting

| Part | Host |
|---|---|
| Site, `/admin` and `api/` | Vercel (`boistanwrld.com`) |
| Database, sign-in, file storage | Supabase |
| Email | Resend (`letters@boistanwrld.com`) |

## Working on it

- Tests: `node --test tests/*.test.js`
- Local site with working API: `vercel dev` (a plain static server has no `/api`)
- Environment variables (set in Vercel, never committed): `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `SITE_URL`, `CRON_SECRET`
- `/admin` needs a password and an authenticator-app code; a trusted device only needs the password for 2 weeks after its last use.

The earlier Fastify, Prisma and Railway backend was retired in December 2026 and removed from the repo; it can be recovered from git history.
