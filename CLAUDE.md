# BOI ST#N Official Website (boistanwrld.com)

Artist website and fan platform for BOI ST#N, an Afrobeats/Afro Soul artist. Built and maintained by Stanley (solo developer and the artist).

## How we work
- **Propose before building.** For anything beyond a small fix, outline the plan (files, approach, trade-offs) and wait for approval. Use plan mode for multi-file changes.
- Stanley reviews every change. Keep diffs focused; don't refactor unrelated code in the same change.
- Never run anything that writes to the live Supabase database, Railway or Vercel production without an explicit yes in chat.

## Stack
| Part | Tech | Host |
|---|---|---|
| `Frontend/` | Vanilla HTML5, CSS3, ES-module JavaScript. **No frameworks, no build step.** Do not introduce React/Next/Tailwind/bundlers. | Vercel (static, `vercel.json` → `outputDirectory: Frontend`) |
| `api/` | Vercel functions, plain JavaScript, no dependencies: public letters, signup, confirm, unsubscribe, admin config | Vercel |
| `Frontend/admin/` | `/admin`: letters, categories, subscribers. Signs in with Supabase Auth; row-level security is the access control | Vercel |
| Database | Supabase Postgres. New tables are in `supabase/migrations/`; the old ones came from `prisma db push` | Supabase |

## Pages (Frontend/)
- `index.html`: **the live homepage** (Altura-inspired redesign). Runs on `js/worlds.js` + `css/site.css` (rebuilt Dec 2026 from the approved mockups; the JS name is legacy but current).
- The full letters archive (search, themes, all 200, `#letter-N` share links) lives in the homepage Letters section. The old `classic.html` page and its `script.js`, `styles.css`, `boi-audio-manager.js`, `sound-config.json` were removed in Dec 2026; `vercel.json` redirects `/classic.html` to `/#letters`.
- `js/intro-guard.js`: plain (non-module) script that opens the site if hero.js or worlds.js fails, so nobody is stuck behind the intro. Keep it before the module scripts.
- `worlds.html`: tiny stub. Shared: `js/analytics.js`, `js/ui-utils.js`, `js/sound.js` (all sound is generated live with Web Audio; no audio files), `letters.json`, `Images/`.

## Commands
- Function tests: `node --test tests/*.test.js`
- Local site with working letters and signup: `vercel dev` (a plain static server has no `/api`)
- Vercel env: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `SITE_URL`, `SENTRY_DSN` (server errors go to Sentry; unset = off)
- Letters are edited in `/admin`, not in `Frontend/letters.json` (that file is only the original import)
- Schema changes: add a numbered file in `supabase/migrations/`, apply to live Supabase only after an explicit yes
- Launch readiness: `/launch-check`

## Brand (full rules in `.agent/rules/`, read them when touching UI, sections, navigation or the character)
- Concept: "Letters": music as personal messages and journal entries. Tone: warm, honest, vulnerable, healing. Never cold, techy, cyberpunk or corporate-futuristic.
- Palette: Deep Charcoal `#0B0B0B`, Burnt Gold `#D4AF37`, Off-White `#F5F5F5`, Grey `#A8A8A8`. Font: Outfit.
- Single page, **six sections**: Music, Gallery, Videos, Shows, Letters & Journal, About BOI ST#N.
- The "worlds" concept is **dropped**: never frame sections as worlds, rooms or a universe in visible copy, nav or new features. File and code names still say "worlds" (see Pages); that's fine, don't rename or delete them without asking.
- **No merch, store, cart, checkout, payments or paid membership tiers** until Stanley says otherwise.
- The guide character has three states (intro, idle home-anchor, transition walk); see `.agent/rules/character-guide-system.md`.
- Domain is **boistanwrld.com** (not boistn.world). Letter share tweets tag @letterfroboistn.

## Design rules (don't look "vibe coded")
Stanley's rule (Dec 2026): premium beats these bans. Where a banned look is chosen on purpose to make the site feel premium, it's allowed; flag the override. Grain is approved site-wide (`.grain` in `site.css`), plus the record wall, gallery black-and-white-to-colour, departures-board shows, word-by-word letters and the About dot portrait.
Avoid by default: purple-to-blue gradients, gradient headline text, emojis/emoji icons, bordered cards, glass cards (`backdrop-filter`), pill-shaped buttons, three icon boxes in a row, badges above headlines, Lottie icons, fade-in-on-scroll sections, cursor-following effects, fading hover buttons, uniform cookie-cutter spacing, serif italics, grain textures, buzzwords and filler copy. (The README's "glassmorphism UI" line is outdated; don't add more.)
Always: check contrast on the dark palette, mobile-first layouts, real alt text, compressed images (WebP variants exist in `Frontend/Images/`).
Never: fake reviews, fake stats/metrics, fake accounts, AI-generated stock photos/copy, AI generator meta tags.

## Security rules
- Never read, print or edit `.env` files. Env var names are listed under Commands above.
- The old Fastify/Prisma/Railway backend was deleted in Dec 2026; it is recoverable from git history (the commit before the one that removed `backend/`).
- Admin routes (`/api/admin`) must require a signed-in admin the database accepts (`rpc/am_admin`: the authenticator code passed in this session, or a remembered device let it in); check on every handler.
- Remembered devices (migration 0014): Sign out ends the session on Supabase. A device that passed the code keeps only a device key (`boi-admin-device` in localStorage, hash in `private.admin_devices`); password + key = no code, for 14 days from last use. Never keep a session's tokens after Sign out.
- Validate all input; keep rate limiting on.
- Never log secrets. Keep secrets off the frontend.

## Review agents (`.claude/agents/`)
`security-reviewer`, `ui-reviewer`, `code-reviewer`, `performance-analyzer`, `api-documenter`, `test-writer`, `brand-copy-reviewer`. Run the relevant reviewers before calling a feature done.
