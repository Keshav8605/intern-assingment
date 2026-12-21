import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const template = readFileSync(".env.example", "utf8");
const env = template.replace(
  /^(WEBHOOK_SECRET|SESSION_SIGNING_SECRET|TEST_TOOLS_ACCESS_KEY)=""$/gm,
  (_, name) =>
    name + '="' + randomBytes(name === "TEST_TOOLS_ACCESS_KEY" ? 18 : 32).toString("base64url") + '"',
);
writeFileSync(".env", env, { flag: "wx", mode: 0o600 });
console.log("Created .env. Find your evaluator access key in TEST_TOOLS_ACCESS_KEY.");
