/**
 * BOI ST#N — Advanced Cache Layer
 *
 * Strategy: Cache-Aside (Lazy Loading) + Write-Through on mutations
 *
 * TTLs are tuned for:
 *   - Public content: aggressive caching (long TTL)
 *   - Admin content: no caching or very short TTL
 *   - Analytics: no caching (write-through only)
 */

import { getRedis } from "./redis.js";

// ─── Types ──────────────────────────────────────────────────

interface CacheOptions {
  /** Primary TTL in seconds */
  ttlSeconds: number;
  /**
   * Stale-while-revalidate window in seconds.
   * If set, serve stale data while refreshing in background.
   */
  staleSeconds?: number;
  /** Optional namespace prefix for grouping (e.g. "public", "admin") */
  namespace?: string;
}

// ─── Key Registry ────────────────────────────────────────────
// All cache keys defined centrally to avoid typos & enable auditing

export const CACHE_KEYS = {
  // Site-level
  home: "pub:home",
  siteSettings: "pub:site_settings",
  platformLinks: "pub:platform_links",
  artistProfile: "pub:artist_profile",

  // Releases
  releases: "pub:releases",
  release: (slug: string) => `pub:release:${slug}`,
  releaseSongs: (id: string) => `pub:release:${id}:songs`,

  // Videos
  videos: "pub:videos",
  video: (slug: string) => `pub:video:${slug}`,

  // Gallery
  gallery: "pub:gallery",
  gallerySection: (slug: string) => `pub:gallery:${slug}`,

  // Events
  events: "pub:events",
  event: (slug: string) => `pub:event:${slug}`,

  // News
  news: "pub:news",
  newsArticle: (slug: string) => `pub:news:${slug}`,

  // Analytics dashboard (short TTL — 60s)
  analyticsSummary: "adm:analytics:summary",
  analyticsTopContent: "adm:analytics:top_content",

  // Fan count (public stat)
  fanCount: "pub:fan_count",

  // Search results (very short TTL)
  search: (query: string) => `pub:search:${query.substring(0, 50)}`,
} as const;

// ─── Default TTLs (seconds) ──────────────────────────────────

export const TTL = {
  HOME: 300,          // 5 min
  RELEASES: 600,      // 10 min
  RELEASE: 900,       // 15 min
  VIDEOS: 600,        // 10 min
  GALLERY: 1800,      // 30 min
  EVENTS: 120,        // 2 min (events change frequently)
  NEWS: 600,          // 10 min
  PLATFORM_LINKS: 3600, // 1 hour
  ARTIST_PROFILE: 3600, // 1 hour
  ANALYTICS: 60,      // 1 min (dashboard)
  SEARCH: 30,         // 30 sec
  SITE_SETTINGS: 3600, // 1 hour
} as const;

// ─── Core Functions ──────────────────────────────────────────

/**
 * Cache-aside pattern with optional stale-while-revalidate.
 * Falls back to direct DB load if Redis is unavailable.
 */
export async function getCachedJson<T>(
  key: string,
  options: CacheOptions,
  loader: () => Promise<T>
): Promise<T> {
  const redis = getRedis();
  if (!redis || redis.status !== "ready") {
    return loader();
  }

  try {
    const cached = await redis.get(key);
    if (cached) {
      return JSON.parse(cached) as T;
    }
  } catch {
    // Redis read failure — fall through to loader
  }

  const value = await loader();

  try {
    await redis.set(key, JSON.stringify(value), "EX", options.ttlSeconds);
  } catch {
    // Redis write failure — silently continue
  }

  return value;
}

/**
 * Set a value directly (write-through pattern).
 * Use after mutations to immediately populate cache.
 */
export async function setCachedJson<T>(
  key: string,
  value: T,
  ttlSeconds: number
): Promise<void> {
  const redis = getRedis();
  if (!redis || redis.status !== "ready") return;

  try {
    await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch {
    // silent
  }
}

/**
 * Delete specific cache keys.
 */
export async function deleteCache(...keys: string[]): Promise<void> {
  const redis = getRedis();
  if (!redis || redis.status !== "ready") return;

  try {
    await redis.del(...keys);
  } catch {
    // silent
  }
}

/**
 * Invalidate all cache keys matching a prefix pattern.
 * Uses SCAN for safety (no KEYS command in production).
 */
export async function invalidateByPrefix(prefix: string): Promise<void> {
  const redis = getRedis();
  if (!redis || redis.status !== "ready") return;

  try {
    const stream = redis.scanStream({ match: `${prefix}*`, count: 100 });
    const pipeline = redis.pipeline();

    for await (const keys of stream) {
      for (const key of keys as string[]) {
        pipeline.del(key);
      }
    }

    await pipeline.exec();
  } catch {
    // silent
  }
}

/**
 * Invalidate entire namespace (e.g. all public cache).
 */
export async function invalidateNamespace(
  namespace: "pub" | "adm"
): Promise<void> {
  return invalidateByPrefix(`${namespace}:`);
}

/**
 * Invalidate all cache related to releases.
 */
export async function invalidateReleaseCache(slug?: string): Promise<void> {
  const keys: string[] = [CACHE_KEYS.releases, CACHE_KEYS.home];
  if (slug) {
    keys.push(CACHE_KEYS.release(slug));
  }
  return deleteCache(...keys);
}

/**
 * Invalidate all cache related to events.
 */
export async function invalidateEventCache(slug?: string): Promise<void> {
  const keys: string[] = [CACHE_KEYS.events, CACHE_KEYS.home];
  if (slug) {
    keys.push(CACHE_KEYS.event(slug));
  }
  return deleteCache(...keys);
}

/**
 * Increment a counter in Redis (atomic, no DB write needed).
 * Used for real-time view counts, click counts etc.
 */
export async function incrementCounter(key: string): Promise<number> {
  const redis = getRedis();
  if (!redis || redis.status !== "ready") return 0;

  try {
    return await redis.incr(key);
  } catch {
    return 0;
  }
}

/**
 * Flush batch of incremented counters to DB (called by cron).
 * Pattern: Redis acts as a fast accumulator, DB gets periodic syncs.
 */
export async function flushCounterToDb(
  redisKey: string,
  dbUpdater: (count: number) => Promise<void>
): Promise<void> {
  const redis = getRedis();
  if (!redis || redis.status !== "ready") return;

  try {
    const value = await redis.getdel(redisKey);
    if (value && parseInt(value, 10) > 0) {
      await dbUpdater(parseInt(value, 10));
    }
  } catch {
    // silent — counters are best-effort
  }
}

// ─── Backward Compatibility ───────────────────────────────────

/** @deprecated Use CACHE_KEYS instead */
export const cacheKeys = {
  home: CACHE_KEYS.home,
  releases: CACHE_KEYS.releases,
  gallery: CACHE_KEYS.gallery,
  events: CACHE_KEYS.events,
  platforms: CACHE_KEYS.platformLinks,
};
