import { execFileSync } from "node:child_process";
if (process.env.VERCEL_ENV === "production") {
  const env = { ...process.env, DATABASE_URL: process.env.DIRECT_URL || process.env.DATABASE_URL };
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env,
    stdio: "inherit",
  });
  execFileSync(process.execPath, ["--import", "tsx", "prisma/seed.ts"], { env, stdio: "inherit" });
}
execFileSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], { stdio: "inherit" });
