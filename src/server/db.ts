import "server-only";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

declare global {
  var __pos_prisma: PrismaClient | undefined;
}

function createClient() {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    // Each serverless instance keeps a tiny pool; the Supabase pooler in front
    // of DATABASE_URL does the real multiplexing.
    max: 3,
    // Fail fast on a dead network instead of hanging a customer's request.
    connectionTimeoutMillis: 8000,
  });
  return new PrismaClient({ adapter });
}

export const prisma = globalThis.__pos_prisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalThis.__pos_prisma = prisma;

export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
