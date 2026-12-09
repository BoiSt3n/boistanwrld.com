/**
 * BOI ST#N — Analytics Route
 *
 * Receives analytics events from the frontend.
 * Privacy-first: no raw IPs, hashed visitor identity.
 */

import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";

const eventSchema = z.object({
  type: z.enum([
    "PAGE_VIEW",
    "STREAM_CLICK",
    "SOCIAL_CLICK",
    "VIDEO_PLAY",
    "VIDEO_PAUSE",
    "VIDEO_COMPLETE",
    "MEDIA_VIEW",
    "FAN_SIGNUP",
    "EVENT_INTEREST",
    "PLAYER_PREVIEW",
    "SONG_LIKE",
    "RELEASE_VIEW",
    "NEWS_VIEW",
    "SHARE",
    "MERCH_VIEW",
    "MERCH_ADD_CART",
    "SEARCH",
    "NOTIFICATION_CLICK",
    "DOWNLOAD",
    "SONG_PLAYED",
    "LETTER_COMPLETED",
    "PLAYLIST_ADDED",
    "PLAYLIST_LINK_COPIED",
  ]),
  path: z.string().max(500).optional(),
  entity: z.string().max(100).optional(),
  entityId: z.string().max(100).optional(),
  referrer: z.string().max(500).optional(),
  utm_source: z.string().max(100).optional(),
  utm_medium: z.string().max(100).optional(),
  utm_campaign: z.string().max(100).optional(),
  sessionId: z.string().max(100).optional(),
  visitorHash: z.string().max(100).optional(), // pre-hashed by client
  duration: z.number().int().min(0).max(86400).optional(), // seconds
  meta: z.record(z.unknown()).optional(),
});

export const analyticsRoutes: FastifyPluginAsync = async (app) => {
  // navigator.sendBeacon() posts strings as text/plain, which Fastify hands
  // over as a raw string, so every beacon failed validation. Parse text/plain
  // as JSON here. Scoped to this plugin only; other routes are unaffected.
  app.removeContentTypeParser("text/plain");
  app.addContentTypeParser("text/plain", { parseAs: "string" }, (_req, body, done) => {
    try {
      done(null, JSON.parse(body as string));
    } catch {
      done(null, undefined); // falls through to schema validation -> 400
    }
  });

  const eventHandler = async (request: any, reply: any) => {
    if (!env.ANALYTICS_ENABLED) {
      return reply.status(204).send();
    }

    const result = eventSchema.safeParse(request.body);
    if (!result.success) {
      return reply.status(400).send({ error: "INVALID_EVENT" });
    }

    const data = result.data;

    // Detect device from User-Agent header
    const ua = request.headers["user-agent"] ?? "";
    const device = /mobile/i.test(ua) ? "mobile" : /tablet/i.test(ua) ? "tablet" : "desktop";

    // Get country from CF header (Cloudflare) or X-Country header
    const country =
      (request.headers["cf-ipcountry"] as string) ??
      (request.headers["x-country"] as string) ??
      undefined;

    await prisma.analyticsEvent.create({
      data: {
        ...data,
        meta: (data.meta ?? null) as any,
        device,
        country,
      },
    });

    return reply.status(204).send();
  };

  // POST /api/analytics/event — Track an event (singular)
  app.post("/event", {
    config: { rateLimit: { max: 200, timeWindow: "1 minute" } },
    handler: eventHandler,
  });

  // POST /api/analytics/events — Track an event (plural alias for client compatibility)
  app.post("/events", {
    config: { rateLimit: { max: 200, timeWindow: "1 minute" } },
    handler: eventHandler,
  });

  // POST /api/analytics/batch — Batch event upload (offline support)
  app.post("/batch", {
    config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    handler: async (request, reply) => {
      if (!env.ANALYTICS_ENABLED) {
        return reply.status(204).send();
      }

      const batchSchema = z.array(eventSchema).max(50);
      const result = batchSchema.safeParse(request.body);
      if (!result.success) {
        return reply.status(400).send({ error: "INVALID_BATCH" });
      }

      const ua = request.headers["user-agent"] ?? "";
      const device = /mobile/i.test(ua) ? "mobile" : /tablet/i.test(ua) ? "tablet" : "desktop";
      const country = (request.headers["cf-ipcountry"] as string) ?? undefined;

      await prisma.analyticsEvent.createMany({
        data: result.data.map((event) => ({ ...event, meta: (event.meta ?? null) as any, device, country })),
        skipDuplicates: true,
      });

      return reply.status(204).send();
    },
  });
};
