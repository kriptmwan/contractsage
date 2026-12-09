/**
 * fix-imports.mjs — post-process tsc-emitted output under dist/.
 *
 * Why this exists: the Forge bundler (webpack) only resolves
 * EXTENSIONLESS relative imports (it appends .ts from
 * resolve.extensions; it has no extensionAlias, so `./x.js` does NOT
 * resolve to `x.ts`). The source therefore uses extensionless
 * imports, which tsc preserves verbatim on emit — and Node cannot run
 * extensionless ESM imports. This script adds an explicit `.js` to
 * every relative extensionless import/export in dist/ whose target
 * exists as a .js file, so `node --test dist/...` works.
 *
 * Usage: node scripts/fix-imports.mjs [distDir]   (default: dist)
 */
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, extname, join } from "node:path";

const root = process.argv[2] ?? "dist";

// Matches: from "./x" / from '../x' / import "./x" / export * from "./x"
const IMPORT_RE =
  /((?:from\s*|import\s+|export\s+\*\s+from\s*)(['"])(\.{1,2}\/[^'"]+?)\2)/g;

async function* jsFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* jsFiles(path);
    else if (entry.name.endsWith(".js")) yield path;
  }
}

let changedFiles = 0;
for await (const file of jsFiles(root)) {
  const text = await readFile(file, "utf8");
  const fixed = text.replace(IMPORT_RE, (whole, _pre, _q, spec) => {
    if (extname(spec)) return whole; // already has an extension
    if (!existsSync(join(dirname(file), `${spec}.js`))) return whole;
    return whole.slice(0, -1) + ".js" + whole.slice(-1);
  });
  if (fixed !== text) {
    await writeFile(file, fixed, "utf8");
    changedFiles++;
  }
}
console.log(`fix-imports: ${changedFiles} file(s) updated under ${root}/`);
