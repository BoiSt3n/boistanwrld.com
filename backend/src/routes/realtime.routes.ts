import type { FastifyPluginAsync } from "fastify";
import { getRedis } from "../lib/redis.js";

export const realtimeRoutes: FastifyPluginAsync = async (app) => {
  app.get("/announcements", async (request, reply) => {
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    });

    const send = (event: string, data: unknown) => {
      reply.raw.write(`event: ${event}\n`);
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    send("ready", { ok: true, time: new Date().toISOString() });

    const activeRedis = getRedis();
    if (!activeRedis) {
      const interval = setInterval(() => {
        send("heartbeat", { time: new Date().toISOString() });
      }, 30_000);

      request.raw.on("close", () => clearInterval(interval));
      return reply;
    }

    const subscriber = activeRedis.duplicate();
    await subscriber.connect().catch(() => undefined);
    await subscriber.subscribe("boi-stn:announcements");
    subscriber.on("message", (_channel: string, message: string) => {
      try {
        const parsed = JSON.parse(message);
        send("announcement", parsed);
      } catch (err: any) {
        app.log.error(`Failed to parse announcement message from Redis: ${err.message}`);
      }
    });

    request.raw.on("close", async () => {
      await subscriber.unsubscribe("boi-stn:announcements").catch(() => undefined);
      subscriber.disconnect();
    });

    return reply;
  });
};
