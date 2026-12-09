/**
 * Lightweight Solidity parsing helpers (no compiler needed).
 *
 * Everything here works on the comment/string-stripped source, which
 * preserves newlines and offsets, so line numbers always match the
 * original file. Detectors use these helpers instead of hand-rolling
 * regexes over raw text (which is how comments full of the word
 * `selfdestruct` become false positives).
 *
 * Ported from the Arbiter ContractSage Python spec
 * (build/src/contractsage/solidity.py). Zero dependencies, erasable
 * TypeScript only so the same file runs under Node's type stripping
 * and inside the Forge runtime.
 *
 * ONE deliberate deviation from the Python spec: `pragmaAllowsPre080`
 * evaluates the version range correctly (the Python version had
 * false negatives for `<0.8.1`, `<=0.8.0` and compound ranges like
 * `>=0.6.0 <0.9.0`). See the comment on that function.
 */

// ---------------------------------------------------------------------------
// Comment / string stripping (line- and offset-preserving)
// ---------------------------------------------------------------------------

/**
 * Replace comments and string literals with spaces.
 * Newlines are kept, so every offset and line number in the result
 * matches the original source.
 */
export function stripCommentsAndStrings(source: string): string {
  const out: string[] = [];
  let i = 0;
  const n = source.length;
  while (i < n) {
    const c = source[i];
    const nxt = i + 1 < n ? source[i + 1] : "";
    if (c === "/" && nxt === "/") {
      let j = source.indexOf("\n", i);
      if (j === -1) j = n;
      out.push(" ".repeat(j - i));
      i = j;
    } else if (c === "/" && nxt === "*") {
      let j = source.indexOf("*/", i + 2);
      j = j === -1 ? n : j + 2;
      const seg = source.slice(i, j);
      out.push(seg.replace(/[^\n]/g, " "));
      i = j;
    } else if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < n) {
        if (source[j] === "\\") {
          j += 2;
          continue;
        }
        if (source[j] === c) {
          j += 1;
          break;
        }
        if (source[j] === "\n") break;
        j += 1;
      }
      const seg = source.slice(i, j);
      out.push(seg.replace(/[^\n]/g, " "));
      i = j;
    } else {
      out.push(c);
      i += 1;
    }
  }
  return out.join("");
}

/** 1-based line number of `offset` in `source`. */
export function lineOf(source: string, offset: number): number {
  return source.slice(0, offset).split("\n").length;
}

// ---------------------------------------------------------------------------
// Functions
// ---------------------------------------------------------------------------

const VISIBILITY = new Set(["public", "external", "internal", "private"]);
const NON_MODIFIER = new Set([
  ...VISIBILITY,
  "view",
  "pure",
  "payable",
  "virtual",
  "override",
  "returns",
]);

export type FunctionKind = "function" | "constructor" | "fallback" | "receive";

export interface FunctionInfo {
  name: string;
  kind: FunctionKind;
  visibility: string;
  modifiers: string[];
  params: string;
  /** Offset of the opening brace. */
  startOffset: number;
  /** Offset just past the closing brace. */
  endOffset: number;
  /** Offset of the opening brace (same as startOffset). */
  bodyStartOffset: number;
  startLine: number;
  endLine: number;
}

export function functionBody(fn: FunctionInfo, clean: string): string {
  return clean.slice(fn.bodyStartOffset, fn.endOffset);
}

const FUNC_RE =
  /\bfunction\s+(\w*)\s*\(([^)]*)\)\s*([^{;]*)(\{)/gs;
const CTOR_RE = /\bconstructor\s*\(([^)]*)\)\s*([^{;]*)(\{)/gs;
const FALLBACK_RE = /\bfallback\s*\(\s*\)\s*([^{;]*)(\{)/gs;
const RECEIVE_RE = /\breceive\s*\(\s*\)\s*([^{;]*)(\{)/gs;

/** Offset just past the brace matching the `{` at `openIdx`. */
function matchingBrace(clean: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < clean.length; i++) {
    if (clean[i] === "{") depth += 1;
    else if (clean[i] === "}") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return clean.length;
}

/** Split a post-`)` header segment into visibility + modifiers. */
function parseHeader(segment: string): { visibility: string; modifiers: string[] } {
  const withoutReturns = segment.replace(/returns\s*\([^)]*\)/g, " ");
  const tokens = withoutReturns.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
  let visibility = "";
  const modifiers: string[] = [];
  for (const tok of tokens) {
    if (VISIBILITY.has(tok)) {
      visibility = tok;
    } else if (!NON_MODIFIER.has(tok)) {
      modifiers.push(tok);
    }
  }
  return { visibility, modifiers };
}

/** All functions / constructors / fallback / receive in the source. */
export function iterFunctions(clean: string): FunctionInfo[] {
  const found: FunctionInfo[] = [];

  function add(
    name: string,
    kind: FunctionKind,
    params: string,
    segment: string,
    braceIdx: number,
  ): void {
    const { visibility, modifiers } = parseHeader(segment);
    const end = matchingBrace(clean, braceIdx);
    found.push({
      name,
      kind,
      visibility,
      modifiers,
      params,
      startOffset: braceIdx,
      endOffset: end,
      bodyStartOffset: braceIdx,
      startLine: lineOf(clean, braceIdx),
      endLine: end > 0 ? lineOf(clean, end - 1) : 1,
    });
  }

  for (const m of clean.matchAll(FUNC_RE)) {
    // The match ends with `{`; its index is what we need.
    const braceIdx = (m.index ?? 0) + m[0].length - 1;
    add(m[1] || "<anonymous>", "function", m[2], m[3], braceIdx);
  }
  for (const m of clean.matchAll(CTOR_RE)) {
    const braceIdx = (m.index ?? 0) + m[0].length - 1;
    add("constructor", "constructor", m[1], m[2], braceIdx);
  }
  for (const m of clean.matchAll(FALLBACK_RE)) {
    const braceIdx = (m.index ?? 0) + m[0].length - 1;
    add("fallback", "fallback", "", m[1], braceIdx);
  }
  for (const m of clean.matchAll(RECEIVE_RE)) {
    const braceIdx = (m.index ?? 0) + m[0].length - 1;
    add("receive", "receive", "", m[1], braceIdx);
  }

  found.sort((a, b) => a.bodyStartOffset - b.bodyStartOffset);
  return found;
}

/** The function whose body contains `offset`, or undefined. */
export function enclosingFunction(
  functions: FunctionInfo[],
  offset: number,
): FunctionInfo | undefined {
  for (const fn of functions) {
    if (fn.bodyStartOffset <= offset && offset < fn.endOffset) return fn;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// State variables
// ---------------------------------------------------------------------------

const TYPE =
  "(?:uint(?:8|16|32|64|128|256)?|int(?:8|16|32|64|128|256)?|bool" +
  "|address|bytes(?:1|2|4|8|16|32)?|string)";
const VIS_MOD = "(?:(?:public|private|internal|constant|immutable)\\s+)*";

const STATE_RE = new RegExp(
  "(?:^|[;{}])\\s*" + TYPE + "\\s+(?:payable\\s+)?" + VIS_MOD +
    "(?:\\[\\d*\\]\\s*)*(\\w+)\\s*(?:=|;)",
  "gm",
);
const MAPPING_RE = new RegExp(
  "\\bmapping\\s*\\([^)]*\\)\\s*" + VIS_MOD + "(\\w+)\\s*(?:=|;)",
  "g",
);
const CUSTOM_RE = new RegExp(
  "(?:^|[;{}])\\s*(\\w+)\\s+(?:public|private|internal)\\s+(\\w+)\\s*(?:=|;)",
  "gm",
);
const IMM_RE = /\b(?:constant|immutable)\b[^;{]*?\b(\w+)\s*(?:=|;)/g;

function removeFunctionBodies(clean: string, functions: FunctionInfo[]): string {
  const chars = clean.split("");
  for (const fn of functions) {
    for (let i = fn.bodyStartOffset; i < fn.endOffset; i++) {
      if (chars[i] !== "\n") chars[i] = " ";
    }
  }
  return chars.join("");
}

/** Names of contract-level state variables. */
export function collectStateVars(clean: string, functions: FunctionInfo[]): Set<string> {
  const top = removeFunctionBodies(clean, functions);
  const names = new Set<string>();
  for (const m of top.matchAll(STATE_RE)) names.add(m[1]);
  for (const m of top.matchAll(MAPPING_RE)) names.add(m[1]);
  for (const m of top.matchAll(CUSTOM_RE)) names.add(m[2]);
  return names;
}

/** Names declared `constant` or `immutable` (safe targets). */
export function collectImmutableVars(clean: string): Set<string> {
  return new Set([...clean.matchAll(IMM_RE)].map((m) => m[1]));
}

// ---------------------------------------------------------------------------
// Pragma
// ---------------------------------------------------------------------------

const VERSION_RE = /([<>=^~]*)\s*(\d+)\.(\d+)(?:\.(\d+))?/g;

/**
 * Does any `pragma solidity` allow a compiler older than 0.8.0?
 * Returns [allows, lineOfFirstSuchPragma].
 *
 * The range admits a pre-0.8.0 compiler iff its minimum version is
 * below 0.8.0. The minimum is the highest lower bound across the
 * comparators (`""`/`=`/`^`/`~`/`>=` bound from below at the version;
 * `>` is treated the same — the `>0.7.6` edge is vanishingly rare;
 * `<`/`<=` impose no lower bound). This fixes false negatives in the
 * Python spec for `<0.8.1`, `<=0.8.0` and compound ranges such as
 * `>=0.6.0 <0.9.0`, which all admit 0.7.x compilers.
 */
export function pragmaAllowsPre080(clean: string): [boolean, number | null] {
  const versionNum = (maj: number, minor: number, patch: number): number =>
    maj * 10000 + minor * 100 + patch;
  const PRE080 = versionNum(0, 8, 0);

  for (const m of clean.matchAll(/pragma\s+solidity\s+([^;]+);/g)) {
    const stmt = m[1];
    let minVersion = 0; // lowest version the range admits
    for (const vm of stmt.matchAll(VERSION_RE)) {
      const op = vm[1];
      const ver = versionNum(
        parseInt(vm[2], 10),
        parseInt(vm[3], 10),
        parseInt(vm[4] ?? "0", 10),
      );
      if (op === "<" || op === "<=") {
        // No lower bound from this comparator.
        continue;
      }
      if (ver > minVersion) minVersion = ver;
    }
    if (minVersion < PRE080) {
      return [true, lineOf(clean, m.index ?? 0)];
    }
  }
  return [false, null];
}

// ---------------------------------------------------------------------------
// File context (what detectors receive)
// ---------------------------------------------------------------------------

export interface FileContext {
  relpath: string;
  source: string; // original source
  clean: string; // comment/string-stripped source
  lines: string[];
  functions: FunctionInfo[];
  stateVars: Set<string>;
  immutableVars: Set<string>;
  pragmaPre080: [boolean, number | null];
}

export function createFileContext(relpath: string, source: string): FileContext {
  const clean = stripCommentsAndStrings(source);
  const functions = iterFunctions(clean);
  return {
    relpath,
    source,
    clean,
    lines: source.split("\n"),
    functions,
    stateVars: collectStateVars(clean, functions),
    immutableVars: collectImmutableVars(clean),
    pragmaPre080: pragmaAllowsPre080(clean),
  };
}

/** Verbatim source line (1-based), trimmed. */
export function snippet(ctx: FileContext, lineNo: number): string {
  if (lineNo >= 1 && lineNo <= ctx.lines.length) {
    return ctx.lines[lineNo - 1].trim();
  }
  return "";
}
