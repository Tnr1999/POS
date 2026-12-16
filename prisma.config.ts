import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // The CLI (migrate/studio) needs a session-capable connection, so it uses
    // DIRECT_URL (Supabase "Session pooler", port 5432). The running app uses
    // DATABASE_URL (the transaction pooler, port 6543) - see src/server/db.ts.
    url: process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"],
  },
});
