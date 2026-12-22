// Applique les migrations Prisma au moment du build (Vercel).
//
// Cas 1 — base déjà suivie par Prisma Migrate : `prisma migrate deploy` applique
//         uniquement les migrations en attente. Aucune perte de données possible
//         sans migration écrite explicitement.
// Cas 2 — base créée autrefois avec `db push` (pas d'historique, erreur P3005) :
//         on aligne une dernière fois le schéma avec `db push` SANS
//         --accept-data-loss (le build échoue au lieu d'effacer quoi que ce soit),
//         puis on marque toutes les migrations existantes comme appliquées.
import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const PRISMA = join("node_modules", ".bin", process.platform === "win32" ? "prisma.cmd" : "prisma");

function run(args) {
  const r = spawnSync(PRISMA, args, { encoding: "utf8" });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  process.stdout.write(out);
  return { ok: r.status === 0, out };
}

// Scripts de données rejouables (reprise d'historique, paramètres fiscaux), exécutés après
// chaque migration réussie — quel que soit le chemin (base suivie ou baseline).
function runDataScripts() {
  const dataDir = join("prisma", "data");
  let files = [];
  try { files = readdirSync(dataDir).filter((f) => f.endsWith(".sql")).sort(); } catch { return true; }
  for (const f of files) {
    console.log(`[db-deploy] Données : ${f}`);
    if (!run(["db", "execute", "--schema", join("prisma", "schema.prisma"), "--file", join(dataDir, f)]).ok) {
      console.error(`[db-deploy] Échec du script ${f} — build interrompu.`);
      return false;
    }
  }
  return true;
}

const first = run(["migrate", "deploy"]);
if (first.ok) process.exit(runDataScripts() ? 0 : 1);

if (!first.out.includes("P3005")) {
  console.error("\n[db-deploy] Échec de prisma migrate deploy — build interrompu, aucune donnée modifiée.");
  process.exit(1);
}

console.log("\n[db-deploy] Base existante sans historique de migrations : mise en place de la référence (baseline).");
const push = run(["db", "push", "--skip-generate"]);
if (!push.ok) {
  console.error("\n[db-deploy] L'alignement du schéma entraînerait une perte de données — build interrompu.");
  process.exit(1);
}
const dir = join("prisma", "migrations");
const migrations = readdirSync(dir).filter((d) => statSync(join(dir, d)).isDirectory()).sort();
for (const m of migrations) {
  if (!run(["migrate", "resolve", "--applied", m]).ok) process.exit(1);
}
console.log(`[db-deploy] ${migrations.length} migration(s) marquée(s) comme appliquée(s).`);
if (!runDataScripts()) process.exit(1);
