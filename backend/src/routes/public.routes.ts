/**
 * BOI ST#N — Public Content Routes
 *
 * All endpoints are public (no auth required).
 * Redis cache-aside pattern applied throughout.
 *
 * Endpoints:
 * GET /api/public/home       — Home page data bundle
 * GET /api/public/releases   — Published releases
 * GET /api/public/releases/:slug — Single release with songs
 * GET /api/public/videos     — Published videos
 * GET /api/public/gallery    — Gallery sections with visuals
 * GET /api/public/events     — Upcoming events
 * GET /api/public/news       — Published news articles
 * GET /api/public/settings   — Public site settings
 * GET /api/public/search     — Full-text search
 */

import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { getCachedJson, CACHE_KEYS, TTL } from "../lib/cache.js";
import { ApiError } from "../lib/http.js";

// ─── Helpers ─────────────────────────────────────────────────

const mediaSelect = {
  id: true,
  url: true,
  secureUrl: true,
  thumbnailUrl: true,
  blurHash: true,
  alt: true,
  width: true,
  height: true,
} as const;

// ─── Routes ──────────────────────────────────────────────────

export const publicRoutes: FastifyPluginAsync = async (app) => {

  // ── GET /home — Full page data bundle ────────────────────
  app.get("/home", async (_req, reply) => {
    const data = await getCachedJson(CACHE_KEYS.home, { ttlSeconds: TTL.HOME }, async () => {
      const [hero, featuredRelease, releases, upcomingEvents, latestNews, platformLinks, lyricSnippets] = await Promise.all([
        prisma.heroContent.findFirst({ where: { isActive: true }, include: { mediaAsset: { select: mediaSelect } } }),
        prisma.release.findFirst({
          where: { status: "PUBLISHED", featured: true, deletedAt: null },
          include: { coverAsset: { select: mediaSelect }, songs: { take: 10, orderBy: { trackNumber: "asc" } }, links: true },
          orderBy: { featuredOrder: "asc" },
        }),
        prisma.release.findMany({
          where: { status: "PUBLISHED", deletedAt: null },
          take: 6,
          orderBy: { releaseDate: "desc" },
          include: { coverAsset: { select: mediaSelect }, _count: { select: { songs: true } } },
        }),
        prisma.event.findMany({
          where: { status: { in: ["ANNOUNCED", "SOLD_OUT"] }, startsAt: { gte: new Date() }, deletedAt: null },
          take: 4,
          orderBy: { startsAt: "asc" },
        }),
        prisma.newsArticle.findMany({
          where: { status: "PUBLISHED", deletedAt: null },
          take: 3,
          orderBy: { publishedAt: "desc" },
          select: { id: true, slug: true, title: true, excerpt: true, category: true, publishedAt: true, coverAsset: { select: mediaSelect } },
        }),
        prisma.platformLink.findMany({
          where: { isActive: true },
          orderBy: [{ category: "asc" }, { sortOrder: "asc" }],
        }),
        prisma.lyricSnippet.findMany({
          where: { isPublished: true },
          orderBy: { sortOrder: "asc" },
          take: 5,
        }),
      ]);

      return { hero, featuredRelease, releases, upcomingEvents, latestNews, platformLinks, lyricSnippets };
    });

    reply.header("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=60");
    return reply.send(data);
  });

  // ── GET /releases — Paginated release list ───────────────
  app.get("/releases", async (request, reply) => {
    const query = z.object({
      type: z.enum(["ALBUM", "SINGLE", "EP", "MIXTAPE", "COMPILATION"]).optional(),
      cursor: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(50).default(20),
    }).parse(request.query);

    // Decode composite cursor (base64 serialized JSON)
    let decodedCursor: { releaseDate: string; id: string } | undefined;
    if (query.cursor) {
      try {
        const parsed = JSON.parse(Buffer.from(query.cursor, "base64").toString("utf8"));
        if (parsed && typeof parsed.releaseDate === "string" && typeof parsed.id === "string") {
          const date = new Date(parsed.releaseDate);
          if (!isNaN(date.getTime())) {
            decodedCursor = { releaseDate: parsed.releaseDate, id: parsed.id };
          }
        }
      } catch (e) {
        // ignore invalid cursor
      }
    }

    const cacheKey = `${CACHE_KEYS.releases}:${JSON.stringify(query)}`;
    const data = await getCachedJson(cacheKey, { ttlSeconds: TTL.RELEASES }, async () => {
      return prisma.release.findMany({
        where: {
          status: "PUBLISHED",
          deletedAt: null,
          ...(query.type && { type: query.type }),
          ...(decodedCursor && {
            OR: [
              {
                releaseDate: {
                  lt: new Date(decodedCursor.releaseDate)
                }
              },
              {
                releaseDate: new Date(decodedCursor.releaseDate),
                id: {
                  lt: decodedCursor.id
                }
              }
            ]
          })
        },
        take: query.limit,
        orderBy: [
          { releaseDate: "desc" },
          { id: "desc" }
        ],
        include: {
          coverAsset: { select: mediaSelect },
          _count: { select: { songs: true } },
        },
      });
    });

    let nextCursor: string | null = null;
    if (data.length === query.limit) {
      const lastItem = data[data.length - 1];
      if (lastItem && lastItem.releaseDate) {
        const cursorObj = { releaseDate: lastItem.releaseDate.toISOString(), id: lastItem.id };
        nextCursor = Buffer.from(JSON.stringify(cursorObj)).toString("base64");
      }
    }

    reply.header("Cache-Control", "public, max-age=120, s-maxage=600, stale-while-revalidate=120");
    return reply.send({ data, nextCursor });
  });

  // ── GET /releases/:slug — Single release ─────────────────
  app.get("/releases/:slug", async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const data = await getCachedJson(CACHE_KEYS.release(slug), { ttlSeconds: TTL.RELEASE }, async () => {
      return prisma.release.findFirst({
        where: { slug, status: "PUBLISHED", deletedAt: null },
        include: {
          coverAsset: { select: mediaSelect },
          songs: {
            where: { deletedAt: null },
            orderBy: [{ discNumber: "asc" }, { trackNumber: "asc" }],
            include: { links: true, credits: { orderBy: { sortOrder: "asc" } } },
          },
          links: { orderBy: { isPrimary: "desc" } },
          credits: { orderBy: { sortOrder: "asc" } },
          tags: true,
        },
      });
    });

    if (!data) throw new ApiError(404, "NOT_FOUND", "Release not found");
    reply.header("Cache-Control", "public, max-age=180, s-maxage=900, stale-while-revalidate=180");
    return reply.send(data);
  });

  // ── GET /videos — Published videos ───────────────────────
  app.get("/videos", async (request, reply) => {
    const query = z.object({
      type: z.enum(["MUSIC_VIDEO", "VISUALIZER", "BEHIND_THE_SCENES", "PERFORMANCE", "INTERVIEW", "DOCUMENTARY", "LYRIC_VIDEO", "SHORT"]).optional(),
      cursor: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(50).default(12),
    }).parse(request.query);

    // Decode composite cursor
    let decodedCursor: { featured: boolean; publishedAt: string | null; id: string } | undefined;
    if (query.cursor) {
      try {
        const parsed = JSON.parse(Buffer.from(query.cursor, "base64").toString("utf8"));
        if (parsed && typeof parsed.featured === "boolean" && typeof parsed.id === "string") {
          if (parsed.publishedAt === null) {
            decodedCursor = { featured: parsed.featured, publishedAt: null, id: parsed.id };
          } else if (typeof parsed.publishedAt === "string") {
            const date = new Date(parsed.publishedAt);
            if (!isNaN(date.getTime())) {
              decodedCursor = { featured: parsed.featured, publishedAt: parsed.publishedAt, id: parsed.id };
            }
          }
        }
      } catch (e) {
        // ignore invalid cursor
      }
    }

    const cacheKey = `${CACHE_KEYS.videos}:${JSON.stringify(query)}`;
    const data = await getCachedJson(cacheKey, { ttlSeconds: TTL.VIDEOS }, async () => {
      return prisma.video.findMany({
        where: {
          status: "PUBLISHED",
          deletedAt: null,
          ...(query.type && { type: query.type }),
          ...(decodedCursor && {
            OR: [
              // Case 1: Cursor item was featured, and we look for next featured items with older publishedAt
              {
                featured: decodedCursor.featured,
                publishedAt: decodedCursor.publishedAt ? { lt: new Date(decodedCursor.publishedAt) } : undefined,
              },
              {
                featured: decodedCursor.featured,
                publishedAt: decodedCursor.publishedAt ? new Date(decodedCursor.publishedAt) : null,
                id: { lt: decodedCursor.id },
              },
              // Case 2: Cursor item was featured, and we look for non-featured items (if cursor.featured was true)
              ...(decodedCursor.featured ? [{ featured: false }] : []),
            ],
          }),
        },
        take: query.limit,
        orderBy: [
          { featured: "desc" },
          { publishedAt: "desc" },
          { id: "desc" }
        ],
        include: {
          videoAsset: { select: mediaSelect },
          tags: true,
        },
      });
    });

    let nextCursor: string | null = null;
    if (data.length === query.limit) {
      const lastItem = data[data.length - 1];
      if (lastItem) {
        const cursorObj = {
          featured: lastItem.featured,
          publishedAt: lastItem.publishedAt ? lastItem.publishedAt.toISOString() : null,
          id: lastItem.id
        };
        nextCursor = Buffer.from(JSON.stringify(cursorObj)).toString("base64");
      }
    }

    reply.header("Cache-Control", "public, max-age=120, s-maxage=600, stale-while-revalidate=120");
    return reply.send({ data, nextCursor });
  });

  // ── GET /gallery — Gallery sections with visuals ─────────
  app.get("/gallery", async (_req, reply) => {
    const data = await getCachedJson(CACHE_KEYS.gallery, { ttlSeconds: TTL.GALLERY }, async () => {
      return prisma.gallerySection.findMany({
        where: { isPublished: true },
        orderBy: { sortOrder: "asc" },
        include: {
          visuals: {
            where: { isPublished: true, deletedAt: null },
            orderBy: [{ isFeatured: "desc" }, { sortOrder: "asc" }],
            include: { asset: { select: { ...mediaSelect, colors: true } } },
          },
        },
      });
    });

    reply.header("Cache-Control", "public, max-age=300, s-maxage=1800, stale-while-revalidate=300");
    return reply.send(data);
  });

  // ── GET /events — Upcoming & past events ─────────────────
  app.get("/events", async (request, reply) => {
    const query = z.object({
      upcoming: z.string().transform((v) => v !== "false").default("true"),
      limit: z.coerce.number().int().min(1).max(50).default(20),
    }).parse(request.query);

    const cacheKey = `${CACHE_KEYS.events}:${JSON.stringify(query)}`;
    const data = await getCachedJson(cacheKey, { ttlSeconds: TTL.EVENTS }, async () => {
      return prisma.event.findMany({
        where: {
          deletedAt: null,
          ...(query.upcoming
            ? { status: { in: ["ANNOUNCED", "SOLD_OUT"] }, startsAt: { gte: new Date() } }
            : { status: "COMPLETED" }
          ),
        },
        take: query.limit,
        orderBy: { startsAt: query.upcoming ? "asc" : "desc" },
        include: {
          assets: {
            where: { isPrimary: true },
            take: 1,
            include: { asset: { select: mediaSelect } },
          },
        },
      });
    });

    reply.header("Cache-Control", "public, max-age=30, s-maxage=120, stale-while-revalidate=30");
    return reply.send(data);
  });

  // ── GET /news — Published articles ───────────────────────
  app.get("/news", async (request, reply) => {
    const query = z.object({
      category: z.string().optional(),
      cursor: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(50).default(12),
    }).parse(request.query);

    const cacheKey = `${CACHE_KEYS.news}:${JSON.stringify(query)}`;
    const data = await getCachedJson(cacheKey, { ttlSeconds: TTL.NEWS }, async () => {
      return prisma.newsArticle.findMany({
        where: {
          status: "PUBLISHED",
          deletedAt: null,
          ...(query.category && { category: query.category as any }),
        },
        take: query.limit,
        orderBy: [{ isPinned: "desc" }, { publishedAt: "desc" }],
        select: {
          id: true,
          slug: true,
          title: true,
          excerpt: true,
          category: true,
          isPinned: true,
          publishedAt: true,
          coverAsset: { select: mediaSelect },
          tags: true,
        },
      });
    });

    reply.header("Cache-Control", "public, max-age=120, s-maxage=600, stale-while-revalidate=120");
    return reply.send({ data, nextCursor: data.length === query.limit ? data[data.length - 1]?.id : null });
  });

  // ── GET /news/:slug — Single article ─────────────────────
  app.get("/news/:slug", async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const data = await getCachedJson(CACHE_KEYS.newsArticle(slug), { ttlSeconds: TTL.NEWS }, async () => {
      return prisma.newsArticle.findFirst({
        where: { slug, status: "PUBLISHED", deletedAt: null },
        include: { coverAsset: { select: mediaSelect }, tags: true },
      });
    });

    if (!data) throw new ApiError(404, "NOT_FOUND", "Article not found");
    reply.header("Cache-Control", "public, max-age=120, s-maxage=600, stale-while-revalidate=120");
    return reply.send(data);
  });

  // ── GET /settings — Public site settings ─────────────────
  app.get("/settings", async (_req, reply) => {
    const data = await getCachedJson(CACHE_KEYS.siteSettings, { ttlSeconds: TTL.SITE_SETTINGS }, async () => {
      const settings = await prisma.siteSetting.findMany({ where: { isPublic: true } });
      return Object.fromEntries(settings.map((s) => [s.key, s.value]));
    });
    reply.header("Cache-Control", "public, max-age=600, s-maxage=3600, stale-while-revalidate=600");
    return reply.send(data);
  });

  // ── GET /search — Full-text search ───────────────────────
  app.get("/search", {
    config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
    handler: async (request, reply) => {
      const { q } = z.object({ q: z.string().min(1).max(100).trim() }).parse(request.query);

      const cacheKey = CACHE_KEYS.search(q);
      const data = await getCachedJson(cacheKey, { ttlSeconds: TTL.SEARCH }, async () => {
        // Use websearch_to_tsquery for safe search parsing that never fails on special chars
        const [releases, songs, events, news] = await Promise.all([
          prisma.$queryRaw<any[]>`
            SELECT r.id, r.slug, r.title, r.type,
                   CASE WHEN ma.id IS NOT NULL THEN
                     json_build_object(
                       'id', ma.id,
                       'url', ma.url,
                       'secureUrl', ma."secureUrl",
                       'thumbnailUrl', ma."thumbnailUrl",
                       'blurHash', ma."blurHash",
                       'alt', ma.alt,
                       'width', ma.width,
                       'height', ma.height
                     )
                   ELSE NULL END AS "coverAsset"
            FROM releases r
            LEFT JOIN media_assets ma ON r."coverAssetId" = ma.id
            WHERE r.status = 'PUBLISHED'
              AND r."deletedAt" IS NULL
              AND to_tsvector('boistn_search', coalesce(r.title, '') || ' ' || coalesce(r.description, '') || ' ' || coalesce(r.subtitle, '')) @@ websearch_to_tsquery('boistn_search', ${q})
            LIMIT 5;
          `,
          prisma.$queryRaw<any[]>`
            SELECT s.id, s.title,
                   json_build_object(
                     'id', r.id,
                     'slug', r.slug,
                     'title', r.title
                   ) AS release
            FROM songs s
            JOIN releases r ON s."releaseId" = r.id
            WHERE s."deletedAt" IS NULL
              AND r.status = 'PUBLISHED'
              AND to_tsvector('boistn_search', coalesce(s.title, '') || ' ' || coalesce(s.lyrics, '')) @@ websearch_to_tsquery('boistn_search', ${q})
            LIMIT 5;
          `,
          prisma.$queryRaw<any[]>`
            SELECT id, slug, title, city, "startsAt"
            FROM events
            WHERE "deletedAt" IS NULL
              AND to_tsvector('boistn_search', coalesce(title, '') || ' ' || coalesce(description, '') || ' ' || coalesce(city, '')) @@ websearch_to_tsquery('boistn_search', ${q})
            LIMIT 3;
          `,
          prisma.$queryRaw<any[]>`
            SELECT id, slug, title, excerpt
            FROM news_articles
            WHERE status = 'PUBLISHED'
              AND "deletedAt" IS NULL
              AND to_tsvector('boistn_search', coalesce(title, '') || ' ' || coalesce(excerpt, '') || ' ' || coalesce(body, '')) @@ websearch_to_tsquery('boistn_search', ${q})
            LIMIT 3;
          `
        ]);

        return { releases, songs, events, news, query: q };
      });

      return reply.send(data);
    },
  });
};
