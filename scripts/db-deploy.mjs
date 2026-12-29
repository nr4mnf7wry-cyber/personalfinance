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

// Erreurs passagères : base serverless endormie (P1001, délai de connexion P1002/P1008), connexion coupée (P1017) ou
// verrou de migration tenu par un autre build lancé en même temps. La commande est relancée (jusqu'à 4 essais) :
// `migrate deploy` et les scripts de données sont rejouables sans risque (migrations suivies, ON CONFLICT).
const TRANSIENT = /P1001|P1002|P1008|P1017|advisory lock|Can't reach database|Timed out|ECONNRESET|ETIMEDOUT/i;
const WAIT_S = [5, 15, 30];
function sleep(s) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, s * 1000); }

function runOnce(args) {
  const r = spawnSync(PRISMA, args, { encoding: "utf8" });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  process.stdout.write(out);
  return { ok: r.status === 0, out };
}
function run(args) {
  for (let i = 0; ; i++) {
    const r = runOnce(args);
    if (r.ok || i >= WAIT_S.length || !TRANSIENT.test(r.out)) return r;
    console.log(`[db-deploy] Base momentanément indisponible — nouvel essai dans ${WAIT_S[i]} s (${i + 2}/${WAIT_S.length + 1}).`);
    sleep(WAIT_S[i]);
  }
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
