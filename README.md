# BOI ST#N Official Website (boistanwrld.com)

Welcome to the official repository for the BOI ST#N website. This project consists of a high-performance, responsive frontend client and a production-grade Fastify + PostgreSQL + Redis backend.

## Project Structure

```
├── Frontend/             # The website (deployed to Vercel as static files)
│   ├── index.html
│   ├── script.js         # Interactivity + API calls
│   ├── styles.css
│   ├── js/               # analytics, UI and audio helpers
│   ├── boi-audio-manager.js + sound-config.json
│   ├── letters.json      # The 200 letters
│   ├── audio/  Images/  favicons/
│   └── sitemap.xml  robots.txt
├── backend/              # Fastify API (deployed to Railway via Dockerfile)
├── scripts/              # generate-sounds-v2.js (writes into Frontend/audio)
├── .agent/               # Antigravity rules and workflows
└── screenshots/          # Design previews
```

## Hosting

| Part | Host | Domain |
|---|---|---|
| Website (`Frontend/`) | Vercel (static) | `boistanwrld.com` |
| API (`backend/`) | Railway (Docker, always-on) | `api.boistanwrld.com` |
| Database | Supabase Postgres | — |
| Cache | Railway Redis or Upstash | — |

The site calls `https://api.boistanwrld.com` in production and `http://localhost:4000` locally (see the top of `Frontend/script.js`).

---

## 🚀 Quick Start

### 1. Frontend Setup
The frontend is a vanilla web application.
- Run a local static server (opening `index.html` directly won't work: the scripts are ES modules). Set `PUBLIC_SITE_URL` in `backend/.env` to the address it prints, or the API will block it (CORS):
  ```bash
  # Using live-server or similar static server:
  npx live-server Frontend
  ```

### 2. Backend Setup
The backend is a TypeScript application built with Fastify, Prisma, PostgreSQL, and Redis.

```bash
# Change directory to backend
cd backend

# 1. Install dependencies
npm install

# 2. Start PostgreSQL & Redis services locally (Docker required)
docker compose up -d

# 3. Configure environment variables
cp .env.example .env
# -> Edit .env to set your secrets and database strings

# 4. Generate the Prisma client
npx prisma generate

# 5. Create/update database tables (this project has no migration history yet)
npx prisma db push

# 6. Apply PostgreSQL custom functions and DDL schemas
psql $DATABASE_URL -f prisma/schema.sql

# 7. Seed initial database records
npx prisma db seed

# 8. Start local backend in development mode
npm run dev
```

---

## 🛠️ Stack & Technologies

### Frontend
- **Structure**: Semantic HTML5 & SEO-optimized elements
- **Styling**: Vanilla CSS3 (custom properties, grid, flexbox). Brand palette: Deep Charcoal, Burnt Gold, Off-White, Grey; Outfit typeface
- **Logic**: Vanilla ES6 JavaScript (Asynchronous state management, custom animation drivers)

### Backend
- **Framework**: Fastify 5
- **Language**: TypeScript 5
- **ORM**: Prisma 7 (pg adapter)
- **Database**: PostgreSQL 16
- **Caching**: Redis 7
- **Media**: Cloudinary + Supabase Storage
- **Auth**: JWT (HttpOnly cookies)

For more information regarding backend routes, database schema, caching policies, and deployment instructions, refer to the [backend README](backend/README.md).
