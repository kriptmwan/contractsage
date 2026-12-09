/**
 * Demo: audit the DemoVault fixture and print the Markdown report.
 * Usage (from the repo root, after `npm test` or `npx tsc -p tsconfig.json`):
 *   node dist/scripts/demo-audit.js
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { auditSource, renderMarkdown } from "../src/engine/index";

// Resolved from the repo root (this script runs compiled from dist/).
const source = readFileSync(
  join(process.cwd(), "tests/fixtures/DemoVault.sol"),
  "utf8",
);
const report = auditSource("contracts/DemoVault.sol", source);
console.log(renderMarkdown(report));
