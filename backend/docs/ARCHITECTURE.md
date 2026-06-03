# BOI ST#N Backend Architecture

## Goal

The backend silently powers a cinematic, animation-heavy artist experience while
keeping public pages fast, cacheable, and resilient under high traffic.

## Recommended Production Topology

```mermaid
flowchart LR
  U["Fans / Mobile Browsers"] --> CF["Cloudflare CDN + WAF"]
  CF --> V["Vercel / Next.js Frontend"]
  V --> API["Fastify API on Railway/Fly/Vercel Node"]
  API --> R["Redis Cache + Pub/Sub"]
  API --> DB["Supabase Postgres"]
  API --> C["Cloudinary Media CDN"]
  API --> S["Sentry / Logs"]
```

## Rendering Strategy

- Homepage content: fetch from `GET /api/public/home`.
- Releases and gallery: cache with Redis and `stale-while-revalidate`.
- Animations: never wait for non-critical data before first paint.
- Media embeds: lazy render when near viewport.
- Analytics: fire-and-forget to `POST /api/analytics/events`.

## CMS / Admin

The admin system is API-first:

- JWT cookie login
- role-ready users
- dashboard metrics
- hero content editing
- release management
- announcements
- signed media upload flow
- audit logging

Recommended admin UI:

- Next.js App Router `/admin`
- server actions for admin writes
- `GET /api/auth/me` session guard
- direct-to-Cloudinary uploads using `/api/media/sign-upload`

## Database Design

Important normalized entities:

- `HeroContent`: active homepage story state
- `Release`, `Song`, `StreamingLink`: music catalog
- `MediaAsset`: all images, videos, audio, embeds
- `GallerySection`, `Visual`: cinematic media worlds
- `Event`: shows and countdown sync
- `PlatformLink`: social/streaming links for frontend platform sections
- `Announcement`: realtime homepage updates
- `NewsletterSubscriber`, `FanMessage`: community/fan world
- `AnalyticsEvent`: privacy-conscious engagement events

## Caching

Cache keys:

- `public:home`
- `public:releases`
- `public:release:{slug}`
- `public:gallery`
- `public:events`
- `public:platforms`

Admin writes invalidate relevant prefixes. This avoids frontend stutter caused by
heavy dynamic requests during motion transitions.

## Realtime

`GET /api/realtime/announcements` uses Server-Sent Events. Redis pub/sub can
broadcast:

- live announcements
- countdown corrections
- featured content swaps
- fan prompt moments

SSE is lighter than WebSockets and enough for this site.

## Security

- Helmet HTTP hardening
- CORS locked to frontend origin
- signed HTTP-only admin cookies
- CSRF protection for cookie-authenticated writes
- Fastify rate limiting
- Zod request validation
- signed direct uploads
- no raw media proxying through the API
- audit logs for admin actions

## Deployment Recommendation

Best premium setup:

- Frontend: Vercel
- API: Railway, Fly.io, or Vercel Node Functions
- Database: Supabase Postgres
- Cache: Upstash Redis
- Media: Cloudinary
- DNS/WAF/CDN: Cloudflare
- Monitoring: Sentry + provider logs

This gives global edge caching while keeping the backend clean and scalable.
