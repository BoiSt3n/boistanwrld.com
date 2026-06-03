import { Redis } from "ioredis";
import { env } from "../config/env.js";

// ─── Singleton Redis Client ─────────────────────────────────

let _redis: Redis | null = null;

export function connectRedis(): Redis | null {
  if (!env.REDIS_URL) {
    console.warn("⚠️  REDIS_URL not set — cache layer disabled. Running in DB-only mode.");
    return null;
  }

  if (_redis) return _redis;

  _redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 200, 3000), // exponential backoff, max 3s
    connectTimeout: 5000,
    lazyConnect: false,
    enableReadyCheck: true,
    keepAlive: 30000,
    // Connection pool for Upstash / Redis Cloud
    family: 4,
  });

  _redis.on("connect", () => console.log("✅ Redis connected"));
  _redis.on("ready", () => console.log("✅ Redis ready"));
  _redis.on("error", (err) => console.error("❌ Redis error:", err.message));
  _redis.on("close", () => console.warn("⚠️  Redis connection closed"));
  _redis.on("reconnecting", () => console.log("🔄 Redis reconnecting..."));

  return _redis;
}

export function getRedis(): Redis | null {
  return _redis;
}

// Export named `redis` for backwards compat
export const redis = new Proxy({} as Redis, {
  get(_, prop) {
    return _redis ? (_redis as any)[prop] : undefined;
  },
});
