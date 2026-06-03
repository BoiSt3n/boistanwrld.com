/**
 * BOI ST#N — Admin Routes (Protected)
 *
 * All routes require valid JWT + ADMIN/SUPER_ADMIN role.
 * Full CRUD for all content domains.
 */

import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../lib/auth.js";
import { ApiError } from "../lib/http.js";
import {
  invalidateReleaseCache,
  invalidateEventCache,
  invalidateByPrefix,
  deleteCache,
  CACHE_KEYS,
} from "../lib/cache.js";

// ─── Helpers ─────────────────────────────────────────────────

async function logAction(
  actorId: string,
  actorEmail: string,
  action: string,
  entity: string,
  entityId?: string,
  before?: unknown,
  after?: unknown,
  ip?: string
) {
  await prisma.adminAuditLog.create({
    data: { actorId, actorEmail, action, entity, entityId, before: before as any, after: after as any, ip },
  });
}

// ─── Route Handler ───────────────────────────────────────────

export const adminRoutes: FastifyPluginAsync = async (app) => {

  // Apply auth and role-based access control to all routes in this plugin
  app.addHook("preHandler", requireAuth(app));
  app.addHook("preHandler", requireRole(["ADMIN", "SUPER_ADMIN"]));

  // ─── DASHBOARD ──────────────────────────────────────────

  app.get("/dashboard", async (request, reply) => {
    const [
      publishedReleases,
      totalSubscribers,
      unreadContacts,
      upcomingEvents,
      recentAnalytics,
    ] = await Promise.all([
      prisma.release.count({ where: { status: "PUBLISHED", deletedAt: null } }),
      prisma.newsletterSubscriber.count({ where: { status: "CONFIRMED" } }),
      prisma.contactRequest.count({ where: { status: "UNREAD" } }),
      prisma.event.count({ where: { status: { in: ["ANNOUNCED", "SOLD_OUT"] }, startsAt: { gte: new Date() }, deletedAt: null } }),
      prisma.analyticsEvent.groupBy({
        by: ["type"],
        where: { createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        _count: { id: true },
      }),
    ]);

    return reply.send({
      publishedReleases,
      totalSubscribers,
      unreadContacts,
      upcomingEvents,
      recentAnalytics,
    });
  });

  // ─── RELEASES ───────────────────────────────────────────

  const releaseSchema = z.object({
    slug: z.string().min(1).max(200),
    title: z.string().min(1).max(500),
    subtitle: z.string().max(500).optional(),
    description: z.string().optional(),
    type: z.enum(["ALBUM", "SINGLE", "EP", "MIXTAPE", "COMPILATION"]).default("SINGLE"),
    status: z.enum(["DRAFT", "SCHEDULED", "PUBLISHED", "ARCHIVED"]).default("DRAFT"),
    releaseDate: z.string().datetime().optional(),
    coverAssetId: z.string().optional(),
    featured: z.boolean().default(false),
    featuredOrder: z.number().int().optional(),
    sortOrder: z.number().int().default(0),
    recordLabel: z.string().optional(),
    tags: z.array(z.string()).default([]),
  });

  app.get("/releases", async (_req, reply) => {
    const releases = await prisma.release.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: "desc" },
      include: {
        coverAsset: { select: { id: true, url: true, thumbnailUrl: true } },
        _count: { select: { songs: true } },
      },
    });
    return reply.send(releases);
  });

  app.post("/releases", { preHandler: requireRole(["ADMIN", "SUPER_ADMIN"]) }, async (request, reply) => {
    const actor = (request as any).user;
    const data = releaseSchema.parse(request.body);
    const { tags, ...releaseData } = data;

    const existing = await prisma.release.findUnique({ where: { slug: releaseData.slug } });
    if (existing) throw new ApiError(409, "SLUG_CONFLICT", "A release with this slug already exists");

    const release = await prisma.release.create({
      data: {
        ...releaseData,
        releaseDate: releaseData.releaseDate ? new Date(releaseData.releaseDate) : undefined,
        tags: { create: tags.map((tag) => ({ tag })) },
      },
    });

    await logAction(actor.id, actor.email, "CREATE_RELEASE", "Release", release.id, null, release, request.ip);
    await invalidateReleaseCache();

    return reply.status(201).send(release);
  });

  app.patch("/releases/:id", { preHandler: requireRole(["ADMIN", "SUPER_ADMIN"]) }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const actor = (request as any).user;
    const data = releaseSchema.partial().parse(request.body);
    const { tags, ...releaseData } = data;

    const before = await prisma.release.findUnique({ where: { id } });
    if (!before || before.deletedAt) throw new ApiError(404, "NOT_FOUND", "Release not found");

    const release = await prisma.release.update({
      where: { id },
      data: {
        ...releaseData,
        releaseDate: releaseData.releaseDate ? new Date(releaseData.releaseDate) : undefined,
        ...(tags && { tags: { deleteMany: {}, create: tags.map((tag) => ({ tag })) } }),
      },
    });

    await logAction(actor.id, actor.email, "UPDATE_RELEASE", "Release", id, before, release, request.ip);
    await invalidateReleaseCache(release.slug);

    return reply.send(release);
  });

  app.delete("/releases/:id", { preHandler: requireRole(["SUPER_ADMIN"]) }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const actor = (request as any).user;

    const before = await prisma.release.findUnique({ where: { id } });
    if (!before || before.deletedAt) throw new ApiError(404, "NOT_FOUND", "Release not found");

    // Soft delete
    await prisma.release.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAction(actor.id, actor.email, "DELETE_RELEASE", "Release", id, before, null, request.ip);
    await invalidateReleaseCache(before.slug);

    return reply.status(204).send();
  });

  // ─── EVENTS ─────────────────────────────────────────────

  const eventSchema = z.object({
    slug: z.string().min(1),
    title: z.string().min(1),
    description: z.string().optional(),
    type: z.enum(["CONCERT", "CAMPUS_TOUR", "FESTIVAL", "MEET_AND_GREET", "LISTENING_PARTY", "ALBUM_LAUNCH", "PRESS_EVENT", "VIRTUAL"]),
    status: z.enum(["DRAFT", "ANNOUNCED", "SOLD_OUT", "POSTPONED", "COMPLETED", "CANCELLED"]).default("DRAFT"),
    venue: z.string().optional(),
    city: z.string().min(1),
    state: z.string().optional(),
    country: z.string().default("Nigeria"),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime().optional(),
    timezone: z.string().default("Africa/Lagos"),
    ticketUrl: z.string().url().optional(),
    isFree: z.boolean().default(false),
    featured: z.boolean().default(false),
  });

  app.get("/events", async (_req, reply) => {
    return reply.send(await prisma.event.findMany({
      where: { deletedAt: null },
      orderBy: { startsAt: "asc" },
      include: { _count: { select: { rsvps: true } } },
    }));
  });

  app.post("/events", { preHandler: requireRole(["ADMIN", "SUPER_ADMIN"]) }, async (request, reply) => {
    const actor = (request as any).user;
    const data = eventSchema.parse(request.body);

    const event = await prisma.event.create({
      data: { ...data, startsAt: new Date(data.startsAt), endsAt: data.endsAt ? new Date(data.endsAt) : undefined },
    });

    await logAction(actor.id, actor.email, "CREATE_EVENT", "Event", event.id, null, event, request.ip);
    await invalidateEventCache();

    return reply.status(201).send(event);
  });

  app.patch("/events/:id", { preHandler: requireRole(["ADMIN", "SUPER_ADMIN"]) }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const actor = (request as any).user;
    const data = eventSchema.partial().parse(request.body);

    const before = await prisma.event.findUnique({ where: { id } });
    if (!before || before.deletedAt) throw new ApiError(404, "NOT_FOUND", "Event not found");

    const event = await prisma.event.update({
      where: { id },
      data: {
        ...data,
        startsAt: data.startsAt ? new Date(data.startsAt) : undefined,
        endsAt: data.endsAt ? new Date(data.endsAt) : undefined,
      },
    });

    await logAction(actor.id, actor.email, "UPDATE_EVENT", "Event", id, before, event, request.ip);
    await invalidateEventCache(event.slug);

    return reply.send(event);
  });

  // ─── SUBSCRIBERS (Admin view) ────────────────────────────

  app.get("/subscribers", { preHandler: requireRole(["ADMIN", "SUPER_ADMIN"]) }, async (request, reply) => {
    const { status, limit, cursor } = z.object({
      status: z.string().optional(),
      limit: z.coerce.number().default(50),
      cursor: z.string().optional(),
    }).parse(request.query);

    const subscribers = await prisma.newsletterSubscriber.findMany({
      where: { ...(status && { status: status as any }) },
      take: limit,
      skip: cursor ? 1 : 0,
      cursor: cursor ? { id: cursor } : undefined,
      orderBy: { createdAt: "desc" },
    });

    return reply.send({ data: subscribers, nextCursor: subscribers.length === limit ? subscribers[subscribers.length - 1]?.id : null });
  });

  // ─── CONTACT REQUESTS ────────────────────────────────────

  app.get("/contacts", { preHandler: requireRole(["ADMIN", "SUPER_ADMIN"]) }, async (request, reply) => {
    const { status, type, limit } = z.object({
      status: z.string().optional(),
      type: z.string().optional(),
      limit: z.coerce.number().default(50),
    }).parse(request.query);

    return reply.send(await prisma.contactRequest.findMany({
      where: {
        ...(status && { status: status as any }),
        ...(type && { type: type as any }),
      },
      take: limit,
      orderBy: { createdAt: "desc" },
    }));
  });

  app.patch("/contacts/:id/status", { preHandler: requireRole(["ADMIN", "SUPER_ADMIN"]) }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { status, internalNote } = z.object({
      status: z.enum(["UNREAD", "READ", "IN_PROGRESS", "RESOLVED", "ARCHIVED"]),
      internalNote: z.string().optional(),
    }).parse(request.body);

    const contact = await prisma.contactRequest.update({
      where: { id },
      data: {
        status,
        internalNote,
        resolvedAt: status === "RESOLVED" ? new Date() : undefined,
      },
    });

    return reply.send(contact);
  });

  // ─── ANALYTICS (Admin dashboard) ─────────────────────────

  app.get("/analytics/summary", { preHandler: requireRole(["ADMIN", "SUPER_ADMIN"]) }, async (_req, reply) => {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // 30 days

    const [byType, byDay, topContent] = await Promise.all([
      prisma.analyticsEvent.groupBy({
        by: ["type"],
        where: { createdAt: { gte: since } },
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
      }),
      prisma.analyticsEvent.groupBy({
        by: ["type"],
        where: { createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        _count: { id: true },
      }),
      prisma.analyticsEvent.groupBy({
        by: ["entity", "entityId"],
        where: { createdAt: { gte: since }, entity: { not: null } },
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 10,
      }),
    ]);

    return reply.send({ byType, byDay, topContent });
  });

  // ─── SITE SETTINGS ───────────────────────────────────────

  app.get("/settings", async (_req, reply) => {
    const settings = await prisma.siteSetting.findMany();
    return reply.send(Object.fromEntries(settings.map((s) => [s.key, s.value])));
  });

  app.put("/settings/:key", { preHandler: requireRole(["SUPER_ADMIN"]) }, async (request, reply) => {
    const { key } = request.params as { key: string };
    const { value } = z.object({ value: z.unknown() }).parse(request.body);

    const setting = await prisma.siteSetting.upsert({
      where: { key },
      update: { value: value as any },
      create: { key, value: value as any },
    });

    // Invalidate public cache if this is a public setting
    if (setting.isPublic) {
      await deleteCache(CACHE_KEYS.siteSettings, CACHE_KEYS.home);
    }

    return reply.send(setting);
  });

  // ─── AUDIT LOG ───────────────────────────────────────────

  app.get("/audit-log", { preHandler: requireRole(["SUPER_ADMIN"]) }, async (request, reply) => {
    const { limit, cursor } = z.object({
      limit: z.coerce.number().default(50),
      cursor: z.string().optional(),
    }).parse(request.query);

    const logs = await prisma.adminAuditLog.findMany({
      take: limit,
      skip: cursor ? 1 : 0,
      cursor: cursor ? { id: cursor } : undefined,
      orderBy: { createdAt: "desc" },
    });

    return reply.send({ data: logs, nextCursor: logs.length === limit ? logs[logs.length - 1]?.id : null });
  });
};
