// Container entry point: prepares the database, then starts the API.
//   DB_MODE=migrate      (default) apply the tracked migrations in prisma/migrations. Safe for production.
//   DB_MODE=push         sync the schema with `prisma db push`. Refuses changes that could lose data.
//   DB_MODE=push-force   same, but accepts data loss. Local development only.
//   DB_MODE=none         do nothing (you manage the database yourself)
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const prismaJs = fileURLToPath(new URL('../node_modules/prisma/build/index.js', import.meta.url));
const run = (args) => spawnSync(process.execPath, [prismaJs, ...args], { encoding: 'utf8', env: process.env });
const show = (r) => { process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || ''); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mode = (process.env.DB_MODE || 'migrate').toLowerCase();

async function withRetry(args) {
  for (let i = 1; i <= 15; i++) {
    const r = run(args);
    const out = `${r.stdout}${r.stderr}`;
    if (r.status === 0) { show(r); return r; }
    if (/P1001|P1002|Can't reach database/.test(out) && i < 15) { console.log(`Database not ready yet (attempt ${i}/15), waiting...`); await sleep(3000); continue; }
    show(r); return r;
  }
}
const die = (msg) => { console.error(`\n${msg}\n`); process.exit(1); };

if (mode === 'migrate') {
  const r = await withRetry(['migrate', 'deploy']);
  if (r.status !== 0) {
    if (/P3005/.test(`${r.stdout}${r.stderr}`)) die('This database was created before migrations existed (with "db push").\nEasiest fix for local use: run `docker compose down -v` to start with a fresh database.\nOr keep it for now with DB_MODE=push-force in your compose file (it may drop the old OTP columns).');
    die('Migration failed. The server was not started, so nothing was changed silently.');
  }
  // Safety net: warn if the migration files and schema.prisma ever disagree
  const d = run(['migrate', 'diff', '--from-schema-datasource', 'prisma/schema.prisma', '--to-schema-datamodel', 'prisma/schema.prisma', '--exit-code']);
  if (d.status === 2) console.warn('\n[warning] The database does not match schema.prisma. Create a new migration with `npx prisma migrate dev`.\n' + (d.stdout || ''));
} else if (mode === 'push' || mode === 'push-force') {
  const r = await withRetry(['db', 'push', '--skip-generate', ...(mode === 'push-force' ? ['--accept-data-loss'] : [])]);
  if (r.status !== 0) die(mode === 'push' ? 'db push refused. If this is a local throwaway database, set DB_MODE=push-force or run `docker compose down -v`.' : 'db push failed.');
} else if (mode !== 'none') die(`Unknown DB_MODE "${mode}"`);

await import('../src/index.js');
