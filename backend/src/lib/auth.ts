import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ApiError } from "./http.js";

export type JwtUser = {
  sub: string;
  id: string;
  email: string;
  role: "SUPER_ADMIN" | "ADMIN" | "EDITOR" | "VIEWER";
};

// ─── Middleware Factories ─────────────────────────────────────

/**
 * Hook: verify JWT is present and valid.
 * Attaches `request.user` on success.
 */
export function requireAuth(_app: FastifyInstance) {
  return async function (request: FastifyRequest, _reply: FastifyReply) {
    try {
      await request.jwtVerify<JwtUser>();
    } catch {
      throw new ApiError(401, "AUTH_REQUIRED", "Authentication required");
    }
  };
}

/**
 * Hook: require specific roles.
 * Must be used after requireAuth.
 */
export function requireRole(roles: Array<"SUPER_ADMIN" | "ADMIN" | "EDITOR" | "VIEWER">) {
  return async function (request: FastifyRequest, _reply: FastifyReply) {
    const user = (request as any).user as JwtUser | undefined;
    if (!user || !roles.includes(user.role)) {
      throw new ApiError(403, "FORBIDDEN", "You do not have permission for this action");
    }
  };
}

export async function requireAdmin(request: FastifyRequest, _reply: FastifyReply) {
  try {
    const user = await request.jwtVerify<JwtUser>();
    if (!user || (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN")) {
      throw new ApiError(403, "FORBIDDEN", "You do not have permission for this action");
    }
  } catch (err: any) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(401, "AUTH_REQUIRED", "Authentication required");
  }
}

export function getRequestIp(request: FastifyRequest): string {
  return (
    (request.headers["x-forwarded-for"] as string | undefined)
      ?.toString()
      .split(",")[0]
      ?.trim() ?? request.ip
  );
}
