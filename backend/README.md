# BOI ST#N — Backend API

## Overview

Production-grade Fastify + Prisma + PostgreSQL + Redis backend for the BOI ST#N artist website.

## Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Node.js 20 LTS |
| Framework | Fastify 5 |
| ORM | Prisma 7 (adapter-pg) |
| Database | PostgreSQL 16 |
| Cache | Redis 7 (ioredis) |
| Media | Cloudinary + Supabase Storage |
| Auth | JWT (HttpOnly cookies) |
| Validation | Zod |
| Language | TypeScript 5 |

## Quick Start

### Prerequisites
- Node.js 20+
- Docker (for local Postgres + Redis)

### Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start database services
docker compose up -d

# 3. Copy environment variables
cp .env.example .env
# → Edit .env with your credentials

# 4. Generate Prisma client
npx prisma generate

# 5. Run migrations
npx prisma migrate dev --name init

# 6. Apply PostgreSQL extras (extensions, views, functions)
# Connect to your DB and run:
psql $DATABASE_URL -f prisma/schema.sql

# 7. Seed initial data
npx prisma db seed

# 8. Start dev server
npm run dev
```

### Docker (with optional admin tools)

```bash
# Start Postgres + Redis only
docker compose up -d

# Start with PgAdmin + RedisInsight
docker compose --profile tools up -d
```

## API Endpoints

### Public (no auth required)
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/public/home` | Full homepage data bundle |
| GET | `/api/public/releases` | Published releases (paginated) |
| GET | `/api/public/releases/:slug` | Single release with songs |
| GET | `/api/public/videos` | Published videos |
| GET | `/api/public/gallery` | Gallery sections |
| GET | `/api/public/events` | Upcoming events |
| GET | `/api/public/news` | Published news articles |
| GET | `/api/public/news/:slug` | Single article |
| GET | `/api/public/settings` | Public site settings |
| GET | `/api/public/search?q=` | Full-text search |

### Fan Interactions (no auth, rate-limited)
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/fans/subscribe` | Newsletter signup |
| POST | `/api/fans/contact` | Contact form |
| POST | `/api/fans/events/:id/rsvp` | Event RSVP |
| GET | `/api/fans/subscriber-count` | Public fan count |

### Analytics (rate-limited)
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/analytics/event` | Track single event |
| POST | `/api/analytics/batch` | Track batch events |

### Auth
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/auth/login` | Admin login |
| POST | `/api/auth/logout` | Admin logout |
| GET | `/api/auth/me` | Current user |

### Admin (JWT required)
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/admin/dashboard` | Dashboard stats |
| CRUD | `/api/admin/releases` | Manage releases |
| CRUD | `/api/admin/events` | Manage events |
| GET | `/api/admin/subscribers` | View subscribers |
| GET | `/api/admin/contacts` | View contact requests |
| GET | `/api/admin/analytics/summary` | Analytics dashboard |
| CRUD | `/api/admin/settings` | Site settings |
| GET | `/api/admin/audit-log` | Audit trail |

### Media
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/media/upload` | Upload to Cloudinary |
| DELETE | `/api/media/:id` | Delete media asset |

## Database Schema

See [prisma/schema.prisma](prisma/schema.prisma) for the complete schema.

Key models:
- **User** — Admin accounts with RBAC
- **ArtistProfile** — Artist bio, social/streaming links
- **Release** — Albums, Singles, EPs, Mixtapes
- **Song** — Tracks with credits, lyrics, ISRC
- **Video** — Music videos, visualizers, BTS
- **GallerySection / Visual** — Photo galleries
- **Event** — Concerts with RSVP
- **NewsArticle** — Blog posts, press releases
- **NewsletterSubscriber** — Fan community
- **ContactRequest** — Booking, press, collab inquiries
- **AnalyticsEvent** — Privacy-first event tracking
- **Product / Order** — Future merch store (schema ready)
- **FanAccount** — Future fan accounts (schema ready)

## Cache Strategy

Redis cache-aside with the following TTLs:

| Content | TTL |
|---------|-----|
| Homepage bundle | 5 min |
| Releases list | 10 min |
| Single release | 15 min |
| Events | 2 min |
| Gallery | 30 min |
| Platform links | 1 hour |
| Artist profile | 1 hour |
| Analytics | 1 min |

Cache is automatically invalidated on admin mutations.

## Environment Variables

See [.env.example](.env.example) for full reference.

## Deployment

### Recommended: Railway + Supabase + Upstash

```bash
# 1. Push to GitHub
# 2. Connect Railway to GitHub repo
# 3. Set environment variables in Railway dashboard
# 4. Railway auto-deploys on push

# For Supabase database:
# Set DATABASE_URL = pooler connection string (port 6543)
# Set DIRECT_URL = direct connection string (port 5432) — for migrations

# Run migrations on deploy:
npx prisma migrate deploy
```

## Scripts

```bash
npm run dev              # Start dev server with hot reload
npm run build            # Build TypeScript
npm run start            # Start production server
npx prisma generate      # Generate Prisma client
npx prisma migrate dev   # Create + apply migration
npx prisma migrate deploy # Apply migrations (production)
npx prisma db seed       # Seed initial data
npx prisma studio        # Open DB browser
npm run check            # TypeScript type check
```
