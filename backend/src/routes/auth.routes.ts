import type { FastifyPluginAsync } from "fastify";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ApiError, noStore } from "../lib/http.js";
import { getRequestIp, requireAdmin, requireAuth } from "../lib/auth.js";
import { isProduction } from "../config/env.js";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export const authRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    "/login",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      noStore(reply);
      const body = loginSchema.parse(request.body);

      const user = await prisma.user.findUnique({ where: { email: body.email } });
      if (!user || !user.isActive) {
        throw new ApiError(401, "INVALID_LOGIN", "Invalid email or password");
      }

      const valid = await bcrypt.compare(body.password, user.passwordHash);
      if (!valid) {
        throw new ApiError(401, "INVALID_LOGIN", "Invalid email or password");
      }

      const token = await reply.jwtSign(
        { email: user.email, role: user.role },
        { sign: { sub: user.id, expiresIn: "12h" } }
      );

      await prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });

      await prisma.adminAuditLog.create({
        data: {
          actorId: user.id,
          action: "LOGIN",
          entity: "User",
          entityId: user.id,
          ip: getRequestIp(request),
        },
      });

      reply.setCookie("boi_stn_admin", token, {
        httpOnly: true,
        secure: isProduction,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 12,
      });

      const csrfToken = await reply.generateCsrf();

      return {
        user: { id: user.id, email: user.email, role: user.role, name: user.name },
        csrfToken,
      };
    }
  );

  app.post("/logout", { preHandler: requireAuth(app) }, async (_request, reply) => {
    noStore(reply);
    reply.clearCookie("boi_stn_admin", { path: "/" });
    return { ok: true };
  });

  app.get("/me", { preHandler: requireAuth(app) }, async (request, reply) => {
    noStore(reply);
    const auth = request.user as { sub: string };
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: auth.sub },
      select: { id: true, email: true, name: true, role: true, lastLoginAt: true },
    });
    const csrfToken = await reply.generateCsrf();
    return { user, csrfToken };
  });
};
