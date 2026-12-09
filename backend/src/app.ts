import Fastify from "fastify";
import compress from "@fastify/compress";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import csrf from "@fastify/csrf-protection";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { env, isProduction } from "./config/env.js";
import { connectRedis } from "./lib/redis.js";
import { ApiError } from "./lib/http.js";
import { authRoutes } from "./routes/auth.routes.js";
import { publicRoutes } from "./routes/public.routes.js";
import { adminRoutes } from "./routes/admin.routes.js";
import { mediaRoutes } from "./routes/media.routes.js";
import { analyticsRoutes } from "./routes/analytics.routes.js";
import { realtimeRoutes } from "./routes/realtime.routes.js";
import { fanRoutes } from "./routes/fan.routes.js";

export async function buildApp() {
  await connectRedis();

  const app = Fastify({
    logger: {
      level: isProduction ? "info" : "debug",
      redact: ["req.headers.authorization", "req.headers.cookie", "password"],
    },
    bodyLimit: 2_000_000,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  await app.register(compress);

  await app.register(cors, {
    origin: [env.PUBLIC_SITE_URL, env.API_BASE_URL],
    credentials: true,
  });

  await app.register(cookie, {
    secret: env.JWT_SECRET,
  });

  await app.register(jwt, {
    secret: env.JWT_SECRET,
    cookie: {
      cookieName: "boi_stn_admin",
      signed: false,
    },
  });

  await app.register(csrf, {
    cookieOpts: {
      sameSite: "lax",
      secure: isProduction,
      httpOnly: true,
    },
  });

  await app.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW,
  });

  await app.register(multipart, {
    limits: {
      files: 4,
      fileSize: 250 * 1024 * 1024,
    },
  });

  // API docs only in development — don't publish a map of the API in production.
  if (!isProduction) {
    await app.register(swagger, {
      openapi: {
        info: {
          title: "BOI ST#N Backend API",
          version: "1.0.0",
        },
      },
    });

    await app.register(swaggerUi, {
      routePrefix: "/docs",
    });
  }

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ApiError) {
      reply.status(error.statusCode).send({ error: error.code, message: error.message });
      return;
    }

    app.log.error(error);
    reply.status(500).send({ error: "INTERNAL_ERROR", message: "Something went wrong" });
  });

  app.get("/health", async () => ({
    ok: true,
    service: "boi-stn-backend",
    time: new Date().toISOString(),
  }));

  await app.register(authRoutes, { prefix: "/api/auth" });
  await app.register(publicRoutes, { prefix: "/api/public" });
  await app.register(adminRoutes, { prefix: "/api/admin" });
  await app.register(mediaRoutes, { prefix: "/api/media" });
  await app.register(analyticsRoutes, { prefix: "/api/analytics" });
  await app.register(fanRoutes, { prefix: "/api/fans" });
  await app.register(realtimeRoutes, { prefix: "/api/realtime" });

  return app;
}
