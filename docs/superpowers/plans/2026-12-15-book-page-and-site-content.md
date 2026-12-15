# Book page and site content admin — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `/book` page (show, collaboration and press requests plus a press kit) and /admin tabs for Requests, Press kit, About, Gallery and Links.

**Architecture:** Same shape as Music/Videos/Shows: tables in Supabase with admin-only row-level security, /admin writes with the admin's own token, fans read through server functions with the secret key. The booking form posts to a Vercel function that validates, rate-limits, saves and emails Stanley. The homepage keeps today's content in its HTML as the fallback and swaps in the database version when `/api/content` answers.

**Tech Stack:** Vanilla HTML/CSS/ES modules, Vercel functions (no dependencies), Supabase Postgres + Storage (`media` bucket), Resend.

**Spec:** the approved mockup (claude.ai canvas "BOI ST#N book page mockup") and the chat of 15 Dec 2026: stage 1 = /book + Requests + Press kit; stage 2 = About, Gallery, Social links in /admin.

## Global Constraints
- No frameworks, no build step, no npm dependencies in `api/` (CLAUDE.md).
- Palette `#0B0B0B` `#D4AF37` `#F5F5F5` `#A8A8A8`, font Outfit; no emoji, pill buttons, glass or bordered cards.
- Requests go to `boistnofficial@gmail.com` (override with `BOOKING_EMAIL`), from `EMAIL_FROM`, reply-to the sender.
- Everything typed by visitors or the admin is written with `textContent` or HTML-escaped; links must be `https://`.
- Nothing merges to `main` until Stanley has checked the preview. Branches: `book-page` (stage 1), `site-content` (stage 2, on top of `book-page`).

## Review Focus
- A visitor sends the form twice quickly or a bot hammers it: the honeypot and rate limits answer 429 without saving or emailing.
- A visitor types `<script>` or a CR/LF into name/message: the email shows it as text and the subject stays one line.
- The database is unreachable: `/book` and the homepage still show today's built-in content.
- The admin removes every gallery photo or link: the site falls back to the built-in HTML rather than an empty section.
- A press photo upload fails halfway: no row points at a missing file.

---

### Task 1: Database for stage 1 (`supabase/migrations/0011_book_page.sql`)
- Tables `booking_requests` (kind show|collab|press, name, email, show_date, city, venue, work_url, outlet, deadline, message, status new|replied|closed), `press_kit` (single row: bio, photo_credit), `press_photos` (path, full_path, alt, sort).
- RLS: admin select/update/delete on requests (no insert: the server inserts), admin all on press tables. `media` insert policy gains `press` (and `gallery` for stage 2).
- Verify as `anon` and as a signed-in non-admin: no rows, no writes.

### Task 2: `api/book.js`
- `POST`: JSON only, ≤8 KB, honeypot, validation per kind, rate limits (`book:ip` 5/h, `book:to` 3/h, `book:all` 60/h), insert, email Stanley. `GET`: press kit `{ bio, credit, photos: [{ url, full, alt }] }`.
- Tests `tests/book.test.js`: valid show request saves and emails with reply_to; bad email → 400; honeypot → ok without saving; limited → 429; HTML and newlines escaped; GET shape and public URLs.

### Task 3: `/book` page (`Frontend/book.html`, `css/book.css`, `js/book.js`, `js/zip.js`)
- Matches the mockup on phone and laptop; built-in fallback content; kind switch shows the right fields; press kit ZIP built in the browser (stored, CRC-32).
- Tests `tests/zip.test.js`: entries, names and CRCs read back correctly.
- Links: homepage menu, desktop nav, Shows section, footer; sitemap; privacy page section.

### Task 4: Admin Requests + Press kit (`Frontend/admin/book-admin.js`, `index.html`, `admin.css`)
- Requests: filter by status, open one, reply by email, mark replied/closed/new, delete; count of new on the tab.
- Press kit: bio, photo credit, photos (display WebP + full JPEG), alt text, order, remove.

### Task 5: Database for stage 2 (`0012_site_content.sql`), seeded with today's About, gallery and links
### Task 6: `/api/content` returns `about`, `gallery`, `links`; homepage renders them with fallback (tests in `tests/content.test.js`)
### Task 7: Admin About, Gallery, Links (`Frontend/admin/site-admin.js`)
