// Granite & Aurora — Championship Curling: hand-in program.
// Node 22, standard library only. Copies this repository's game/ and
// screenshots/ into $MAKEFUN_OUTPUT_DIR (or /output in the grader) and
// writes dossier.json there using buildDossier from the vendored kit
// library in ./vendor/makefun-game.ts (copied from the kit unchanged).
// Only the entries this program owns (game, screenshots, dossier.json)
// are cleared inside the output directory; the directory itself and
// anything else in it is left untouched.
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Remove one owned entry, first making read-only files writable so a
// read-only mount or a previous run's permissions cannot break us.
function clearOwned(dir: string, name: string): void {
  const target = join(dir, name);
  if (!existsSync(target)) return;
  const stack = [target];
  while (stack.length > 0) {
    const cur = stack.pop() as string;
    try {
      const st = statSync(cur);
      if (st.isDirectory()) {
        for (const entry of readdirSync(cur)) stack.push(join(cur, entry));
        chmodSync(cur, 0o755);
      } else {
        chmodSync(cur, 0o644);
      }
    } catch {
      // Best effort only; rmSync below still gets its chance.
    }
  }
  rmSync(target, { recursive: true, force: true });
}

mkdirSync(out, { recursive: true });
for (const name of ['game', 'screenshots', 'dossier.json']) clearOwned(out, name);
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier.json written.');
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
