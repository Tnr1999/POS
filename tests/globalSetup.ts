import { execSync } from "node:child_process";

/** Point every test at a throw-away database and bring it up to date. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:5433/pos_test";
  process.env.DATABASE_URL = url;
  process.env.DIRECT_URL = url;
  process.env.AUTH_SECRET = "test-secret-test-secret-test-secret";
  process.env.OWNER_PASSWORD = "owner-pw";
  process.env.STAFF_PASSWORD = "staff-pw";
  execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url } });
}
