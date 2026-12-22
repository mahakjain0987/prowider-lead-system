// Creates the schema and seed data. Idempotent; an advisory lock serialises concurrent boots.
import { readFile } from "node:fs/promises";
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(727001)");
  for (const file of ["schema.sql", "seed.sql"]) {
    await client.query(await readFile(new URL(`../db/${file}`, import.meta.url), "utf8"));
  }
  await client.query("COMMIT");
  console.log("database ready");
} finally {
  await client.end();
}
