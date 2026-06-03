# BOI ST#N Official Website (boistanwrld.com)

Welcome to the official repository for the BOI ST#N website. This project consists of a high-performance, responsive frontend client and a production-grade Fastify + PostgreSQL + Redis backend.

## Project Structure

```
├── Images/               # Frontend image assets
├── backend/              # Fastify API server (TypeScript + Prisma ORM)
├── favicons/             # Browser and mobile device icon files
├── index.html            # Main HTML structure for the website
├── script.js             # Client-side interactivity and API integration
├── styles.css            # Custom responsive styles for the user interface
├── letters.json          # Text animation datasets
├── screenshots/          # Design preview screenshots
├── sitemap.xml           # SEO sitemap
└── robots.txt            # Search engine crawler instructions
```

---

## 🚀 Quick Start

### 1. Frontend Setup
The frontend is a vanilla web application.
- Simply open `index.html` directly in your browser or run a local static server:
  ```bash
  # Using live-server or similar static server:
  npx live-server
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

# 5. Run database migrations
npx prisma migrate dev --name init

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
- **Styling**: Vanilla CSS3 (Custom properties, grid, flexbox, glassmorphism UI)
- **Logic**: Vanilla ES6 JavaScript (Asynchronous state management, custom animation drivers)

### Backend
- **Framework**: Fastify 5
- **Language**: TypeScript 5
- **ORM**: Prisma 7 (pg adapter)
- **Database**: PostgreSQL 16
- **Caching**: Redis 7
- **Media**: Cloudinary + Supabase Storage
- **Auth**: JWT (HttpOnly cookies)

For more information regarding backend routes, database schema, caching policies, and deployment instructions, refer to the [backend README](file:///c:/Users/HP/Documents/Codex/2026-05-22/md-boi-st-n-official-website/backend/README.md).
