/**
 * Removes the farm industry modules (poultry, pigs, agriculture) from one
 * organization: their permissions are taken off every role of that
 * organization, so the menus disappear and the API refuses those routes.
 * Everything else (HR, projects, finance, website…) is untouched.
 * Reversible: grants can be given back from Settings › Roles.
 *
 *   npx tsx scripts/hide-farm-modules.ts --slug lakenah [--apply]
 * Without --apply it only counts what would be removed.
 */
import path from "node:path";
import dotenv from "dotenv";
import { Pool } from "pg";

dotenv.config({ path: path.resolve(__dirname, "../.env"), quiet: true });

const PREFIXES = ["poultry", "pigs", "agriculture"];

async function main() {
  const i = process.argv.indexOf("--slug");
  const slug = i === -1 ? "" : (process.argv[i + 1] ?? "").trim().toLowerCase();
  if (!slug) throw new Error("Usage: npx tsx scripts/hide-farm-modules.ts --slug <slug> [--apply]");
  if (slug === "congo-omega" || slug === "congoomega") throw new Error("Refusing to remove farm modules from Congo Omega.");
  const url = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_ADMIN_URL is not set");
  const pool = new Pool({ connectionString: url });
  try {
    const org = await pool.query<{ id: string; display_name: string }>("SELECT id, display_name FROM organizations WHERE slug = $1", [slug]);
    const o = org.rows[0];
    if (!o) throw new Error(`Organization "${slug}" not found`);
    const where = `rp.organization_id = $1 AND rp.permission_id = p.id AND split_part(p.code, '.', 1) = ANY($2::text[])`;
    const count = await pool.query<{ n: string }>(`SELECT count(*)::text AS n FROM role_permissions rp, permissions p WHERE ${where}`, [o.id, PREFIXES]);
    console.log(`${o.display_name}: ${count.rows[0]?.n ?? 0} farm-module grants (${PREFIXES.join(", ")})`);
    if (!process.argv.includes("--apply")) { console.log("Dry run — nothing changed. Add --apply to remove them."); return; }
    const del = await pool.query(`DELETE FROM role_permissions rp USING permissions p WHERE ${where}`, [o.id, PREFIXES]);
    console.log(`Removed ${del.rowCount} grants. Sign out and back in to refresh the menu.`);
  } finally {
    await pool.end();
  }
}

main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
