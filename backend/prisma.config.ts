import { defineConfig } from "prisma/config";
import "dotenv/config";

export default defineConfig({
  earlyAccess: true,
  schema: "./prisma/schema.prisma",
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
  migrate: {
    async adapter() {
      const { PrismaPg } = await import("@prisma/adapter-pg");
      const { Pool } = await import("pg");
      // Use explicit config object to avoid URL-parsing SSL issues
      const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
      if (!connectionString) {
        throw new Error("Set DIRECT_URL or DATABASE_URL in backend/.env before running Prisma migrations.");
      }
      const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });
      return new PrismaPg(pool);
    },
  },
});
