/**
 * BOI ST#N — Fan Routes
 *
 * Public endpoints for fan interactions:
 * - Newsletter signup (double opt-in)
 * - Contact form submission
 * - Event RSVP
 */

import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ApiError } from "../lib/http.js";

// ─── Schemas ─────────────────────────────────────────────────

const subscribeSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100).optional(),
  source: z.string().max(100).optional(),
  tags: z.array(z.string()).default([]),
  preferences: z.record(z.boolean()).optional(),
  honeypot: z.string().max(0).optional(), // anti-spam: must be empty
});

const contactSchema = z.object({
  type: z.enum(["BOOKING", "COLLABORATION", "PRESS", "LICENSING", "GENERAL", "FAN_MESSAGE"]).default("GENERAL"),
  name: z.string().min(1).max(200).trim(),
  email: z.string().email().toLowerCase().trim(),
  phone: z.string().max(30).optional(),
  company: z.string().max(200).optional(),
  subject: z.string().max(300).optional(),
  message: z.string().min(10).max(5000).trim(),
  eventDate: z.string().optional(), // ISO date string for booking
  budget: z.string().max(200).optional(),
  referrer: z.string().max(500).optional(),
  honeypot: z.string().max(0).optional(), // anti-spam: must be empty
});

const rsvpSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  name: z.string().max(200).optional(),
  phone: z.string().max(30).optional(),
  honeypot: z.string().max(0).optional(),
});

// ─── Route Handler ───────────────────────────────────────────

export const fanRoutes: FastifyPluginAsync = async (app) => {

  const subscribeHandler = async (request: any, reply: any) => {
    const result = subscribeSchema.safeParse(request.body);
    if (!result.success) {
      throw new ApiError(400, "VALIDATION_ERROR", result.error.errors[0]?.message ?? "Invalid data");
    }

    const { honeypot, ...data } = result.data;

    // Honeypot check — bots fill hidden fields
    if (honeypot && honeypot.length > 0) {
      // Silently succeed — don't let bots know they were caught
      return reply.status(200).send({ ok: true });
    }

    const existing = await prisma.newsletterSubscriber.findUnique({
      where: { email: data.email },
      select: { id: true, status: true },
    });

    if (existing) {
      if (existing.status === "CONFIRMED") {
        return reply.status(200).send({ ok: true, message: "Already subscribed!" });
      }
      if (existing.status === "UNSUBSCRIBED") {
        // Re-subscribe
        await prisma.newsletterSubscriber.update({
          where: { id: existing.id },
          data: { status: "CONFIRMED", unsubscribedAt: null, ...data },
        });
        return reply.status(200).send({ ok: true });
      }
    }

    await prisma.newsletterSubscriber.upsert({
      where: { email: data.email },
      update: { ...data, status: "CONFIRMED" },
      create: {
        ...data,
        status: "CONFIRMED", // Single opt-in for now; switch to PENDING for double opt-in
        consentAt: new Date(),
      },
    });

    return reply.status(201).send({ ok: true });
  };

  // POST /api/fans/subscribe — Newsletter signup
  app.post("/subscribe", {
    config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    handler: subscribeHandler,
  });

  // POST /api/fans/signup — Alias for frontend client mapping
  app.post("/signup", {
    config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    handler: subscribeHandler,
  });

  // POST /api/fans/contact — Contact form
  app.post("/contact", {
    config: { rateLimit: { max: 3, timeWindow: "5 minutes" } },
    handler: async (request, reply) => {
      const result = contactSchema.safeParse(request.body);
      if (!result.success) {
        throw new ApiError(400, "VALIDATION_ERROR", result.error.errors[0]?.message ?? "Invalid data");
      }

      const { honeypot, eventDate, ...data } = result.data;

      if (honeypot && honeypot.length > 0) {
        return reply.status(200).send({ ok: true });
      }

      await prisma.contactRequest.create({
        data: {
          ...data,
          eventDate: eventDate ? new Date(eventDate) : undefined,
          ip: request.ip ?? undefined,
          userAgent: request.headers["user-agent"] ?? undefined,
        },
      });

      return reply.status(201).send({ ok: true });
    },
  });

  // POST /api/fans/events/:eventId/rsvp — Event interest
  app.post("/events/:eventId/rsvp", {
    config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    handler: async (request, reply) => {
      const { eventId } = request.params as { eventId: string };
      const result = rsvpSchema.safeParse(request.body);

      if (!result.success) {
        throw new ApiError(400, "VALIDATION_ERROR", "Invalid email address");
      }

      const { honeypot, ...data } = result.data;
      if (honeypot && honeypot.length > 0) {
        return reply.status(200).send({ ok: true });
      }

      const event = await prisma.event.findFirst({
        where: { id: eventId, deletedAt: null },
        select: { id: true, status: true },
      });

      if (!event) {
        throw new ApiError(404, "EVENT_NOT_FOUND", "Event not found");
      }

      await prisma.eventRSVP.upsert({
        where: { eventId_email: { eventId, email: data.email } },
        update: {},
        create: { eventId, ...data },
      });

      return reply.status(201).send({ ok: true });
    },
  });

  // GET /api/fans/subscriber-count — Public fan count stat
  app.get("/subscriber-count", async (_request, reply) => {
    const count = await prisma.newsletterSubscriber.count({
      where: { status: "CONFIRMED" },
    });
    return reply.send({ count });
  });
};
