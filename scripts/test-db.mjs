import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

if (!process.env.TEST_DATABASE_URL)
  throw new Error("Set TEST_DATABASE_URL to a test PostgreSQL instance.");
const url = new URL(process.env.TEST_DATABASE_URL);
const schema = "qa_" + randomBytes(12).toString("hex");
url.searchParams.set("schema", schema);
const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
const env = {
  ...process.env,
  DATABASE_URL: url.href,
  SMTP_HOST: "",
  WEBHOOK_SECRET: randomBytes(32).toString("hex"),
};
function run(...args) {
  execFileSync(process.execPath, args, { env, stdio: "inherit" });
}
try {
  run("node_modules/prisma/build/index.js", "migrate", "deploy");
  run("--import", "tsx", "prisma/seed.ts");
  run("--import", "tsx", "tests/postgres.ts");
} finally {
  // The identifier is generated here, never read from the input URL.
  await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
  await db.$disconnect();
}
