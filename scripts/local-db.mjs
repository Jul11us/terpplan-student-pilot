// Brings the local development database (.wrangler/state) up to the migrations in drizzle/. Statements whose
// table, index or column is already there are skipped; no table or row is removed by this script itself.
// Run `npm run dev` once first (it creates the file), stop it, then `npm run db:local`.
import { globSync, readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const files = globSync(".wrangler/state/v3/d1/miniflare-D1DatabaseObject/*.sqlite").filter((file) => !file.endsWith("metadata.sqlite"));
if (!files.length) { console.error("No local database yet: run `npm run dev`, open the site once, stop it, and try again."); process.exit(1); }
for (const file of files) {
  const db = new DatabaseSync(file);
  let applied = 0, skipped = 0;
  for (const name of readdirSync("drizzle").filter((item) => item.endsWith(".sql")).sort()) {
    for (const statement of readFileSync(`drizzle/${name}`, "utf8").split("--> statement-breakpoint").map((item) => item.trim()).filter(Boolean)) {
      try { db.exec(statement); applied += 1; }
      catch (error) {
        if (!/already exists|duplicate column name/i.test(error.message)) throw new Error(`${name}: ${error.message}`);
        skipped += 1;
      }
    }
  }
  db.close();
  console.log(`${applied} statements applied, ${skipped} already there`);
}
