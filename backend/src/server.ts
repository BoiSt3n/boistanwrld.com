import { env } from "./config/env.js";
import { buildApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { getRedis } from "./lib/redis.js";

const app = await buildApp();

const close = async () => {
  app.log.info("Shutting down BOI ST#N backend");
  await app.close();
  await prisma.$disconnect();
  getRedis()?.disconnect();
  process.exit(0);
};

process.on("SIGINT", close);
process.on("SIGTERM", close);

await app.listen({
  port: env.PORT,
  host: "0.0.0.0",
});
