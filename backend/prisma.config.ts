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
      const pool = new Pool(
        connectionString
          ? { connectionString, ssl: { rejectUnauthorized: false } }
          : {
              host: process.env.DB_HOST ?? "aws-0-eu-west-1.pooler.supabase.com",
              port: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 5432,
              database: process.env.DB_NAME ?? "postgres",
              user: process.env.DB_USER ?? "postgres.cfyohhznphctubrqoqua",
              password: process.env.DB_PASSWORD ?? "B0i_stan200",
              ssl: { rejectUnauthorized: false },
            }
      );
      return new PrismaPg(pool);
    },
  },
});
