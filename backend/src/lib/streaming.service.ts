/**
 * BOI ST#N — Streaming Platform Service
 *
 * Platform-agnostic service for:
 * - Embed URL generation from templates
 * - URL validation per platform
 * - Platform ID extraction from store URLs
 * - Platform metadata caching
 *
 * Adding a new platform requires ZERO code changes here.
 * All platform config lives in the `streaming_platforms` DB table.
 */

import { prisma } from "./prisma.js";
import { getCachedJson, CACHE_KEYS, TTL } from "./cache.js";

// ─── Types ───────────────────────────────────────────────────

export interface PlatformWithLinks {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  color: string | null;
  embedSupported: boolean;
  embedTemplate: string | null;
  urlTemplate: string | null;
  sortOrder: number;
}

// ─── Platform Registry ───────────────────────────────────────

/**
 * Get all active streaming platforms from DB (cached).
 * This is the single source of truth for platform config.
 */
export async function getAllPlatforms(category?: string): Promise<PlatformWithLinks[]> {
  const cacheKey = category ? `${CACHE_KEYS.platformLinks}:${category}` : CACHE_KEYS.platformLinks;

  return getCachedJson(cacheKey, { ttlSeconds: TTL.PLATFORM_LINKS }, async () => {
    return prisma.streamingPlatform.findMany({
      where: { isActive: true, ...(category ? { category } : {}) },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        slug: true,
        icon: true,
        color: true,
        embedSupported: true,
        embedTemplate: true,
        urlTemplate: true,
        sortOrder: true,
      },
    });
  });
}

/**
 * Get a single platform by slug (cached).
 */
export async function getPlatformBySlug(slug: string): Promise<PlatformWithLinks | null> {
  const platforms = await getAllPlatforms();
  return platforms.find((p) => p.slug === slug) ?? null;
}

// ─── Embed Generation ────────────────────────────────────────

/**
 * Generate an embed URL from a platform's template and content ID.
 *
 * Example:
 *   template = "https://embed.music.apple.com/gb/album/{id}"
 *   contentId = "1234567890"
 *   → "https://embed.music.apple.com/gb/album/1234567890"
 *
 * If no template or contentId, returns null.
 */
export function generateEmbedUrl(
  platform: Pick<PlatformWithLinks, "embedTemplate" | "embedSupported">,
  contentId: string | null | undefined
): string | null {
  if (!platform.embedSupported || !platform.embedTemplate || !contentId) {
    return null;
  }
  return platform.embedTemplate.replace(/\{id\}/g, contentId);
}

/**
 * Extract a content ID from a full store URL using a platform's urlTemplate.
 *
 * Example:
 *   urlTemplate = "https://open.spotify.com/album/{id}"
 *   url = "https://open.spotify.com/album/5dQC7HZznCLPmj7kNWkzC0"
 *   → "5dQC7HZznCLPmj7kNWkzC0"
 */
export function extractContentId(
  platform: Pick<PlatformWithLinks, "urlTemplate">,
  url: string
): string | null {
  if (!platform.urlTemplate) return null;

  // Convert template to regex: replace {id} with capture group
  const escaped = platform.urlTemplate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = escaped.replace("\\{id\\}", "([\\w-]+)");

  try {
    const match = url.match(new RegExp(pattern, "i"));
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

/**
 * Validate a URL matches the expected domain for a given platform.
 * Uses the urlTemplate as the domain reference.
 */
export function validatePlatformUrl(
  platform: Pick<PlatformWithLinks, "slug" | "urlTemplate">,
  url: string
): { valid: boolean; reason?: string } {
  try {
    new URL(url); // throws if invalid URL
  } catch {
    return { valid: false, reason: "Invalid URL format" };
  }

  if (!platform.urlTemplate) {
    // No template = accept any HTTPS URL
    return url.startsWith("https://")
      ? { valid: true }
      : { valid: false, reason: "URL must use HTTPS" };
  }

  const templateDomain = new URL(platform.urlTemplate).hostname.replace(/^www\./, "");
  const urlDomain = new URL(url).hostname.replace(/^www\./, "");

  // Allow subdomain variants (e.g. music.apple.com matches apple.com template)
  if (!urlDomain.endsWith(templateDomain)) {
    return {
      valid: false,
      reason: `URL does not match expected domain for ${platform.slug} (expected: ${templateDomain})`,
    };
  }

  return { valid: true };
}

// ─── Apple Music Specific ────────────────────────────────────

/**
 * Generate an Apple Music embed URL from a store URL.
 * Handles both album and song URL formats.
 *
 * Input:  https://music.apple.com/gb/album/something/1234567890
 * Output: https://embed.music.apple.com/gb/album/1234567890
 *
 * Input:  https://music.apple.com/gb/album/something/1234567890?i=9876543210
 * Output: https://embed.music.apple.com/gb/album/1234567890?i=9876543210 (song in album)
 */
export function generateAppleMusicEmbedUrl(storeUrl: string): string | null {
  try {
    const url = new URL(storeUrl);
    if (!url.hostname.includes("music.apple.com")) return null;

    // Convert music.apple.com → embed.music.apple.com
    url.hostname = "embed.music.apple.com";

    // Preserve track query param if present (i=TRACK_ID)
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Generate a Spotify embed URL from a store URL.
 * Input:  https://open.spotify.com/album/5dQC7HZznCLPmj7kNWkzC0
 * Output: https://open.spotify.com/embed/album/5dQC7HZznCLPmj7kNWkzC0
 */
export function generateSpotifyEmbedUrl(storeUrl: string): string | null {
  try {
    const url = new URL(storeUrl);
    if (!url.hostname.includes("spotify.com")) return null;
    url.pathname = url.pathname.replace(/^\/(album|track|playlist|artist)/, "/embed/$1");
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Auto-generate embed URL from store URL based on platform slug.
 * Extend this function as new platforms support embeds.
 */
export function autoGenerateEmbedUrl(platformSlug: string, storeUrl: string): string | null {
  switch (platformSlug) {
    case "apple-music": return generateAppleMusicEmbedUrl(storeUrl);
    case "spotify":     return generateSpotifyEmbedUrl(storeUrl);
    // Add more as platforms add embed support
    default:            return null;
  }
}
