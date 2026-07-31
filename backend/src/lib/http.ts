import type { FastifyReply } from "fastify";

export function publicCache(reply: FastifyReply, seconds = 60, staleSeconds = 300) {
  reply.header(
    "Cache-Control",
    `public, max-age=${seconds}, stale-while-revalidate=${staleSeconds}`
  );
}

export function noStore(reply: FastifyReply) {
  reply.header("Cache-Control", "no-store");
}

export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}
