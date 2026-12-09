/**
 * The 10 deterministic detectors (design.md §Detectors).
 *
 * Every finding comes from code analysis of the scanned source — the
 * detector never hallucinates. Each detector is verified against a
 * vulnerable/clean fixture pair in tests/fixtures/: a detector that
 * fires on its clean fixture is a bug, not a finding.
 *
 * Ported from the Arbiter ContractSage Python spec (docs/design.md).
 * Zero dependencies, erasable TypeScript only.
 */

import {
  makeFinding,
  type Confidence,
  type Finding,
  type Severity,
} from "./finding";
import {
  createFileContext,
  enclosingFunction,
  functionBody,
  lineOf,
  snippet,
  type FileContext,
  type FunctionInfo,
} from "./solidity";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

interface Occurrence {
  offset: number;
  text: string;
}

/** All matches of `re` (global) in `clean`, with offsets. */
function occurrences(clean: string, re: RegExp): Occurrence[] {
  const out: Occurrence[] = [];
  for (const m of clean.matchAll(re)) {
    out.push({ offset: m.index ?? 0, text: m[0] });
  }
  return out;
}

/** The statement containing `offset`: text between the previous `;`/`{`/`}` and the next `;`. */
function statementAt(
  clean: string,
  offset: number,
): { text: string; start: number; end: number } {
  let start = 0;
  for (let i = offset - 1; i >= 0; i--) {
    if (clean[i] === ";" || clean[i] === "{" || clean[i] === "}") {
      start = i + 1;
      break;
    }
  }
  let end = clean.length;
  for (let i = offset; i < clean.length; i++) {
    if (clean[i] === ";") {
      end = i + 1;
      break;
    }
  }
  return { text: clean.slice(start, end), start, end };
}

/** Modifiers that imply access control (owner/admin/role/auth/initializer). */
const ACCESS_MODIFIER_RE = /only|owner|admin|role|auth|initializer/i;

/** Does the function body check `msg.sender` against something? */
function hasMsgSenderCheck(body: string): boolean {
  return /msg\.sender\s*==/.test(body) || /require\s*\(\s*msg\.sender/.test(body);
}

/** Does the function carry an access-control modifier? */
function hasAccessModifier(fn: FunctionInfo): boolean {
  return fn.modifiers.some((m) => ACCESS_MODIFIER_RE.test(m));
}

/** Is the function protected (access modifier or msg.sender check)? */
function isProtected(fn: FunctionInfo, body: string): boolean {
  return hasAccessModifier(fn) || hasMsgSenderCheck(body);
}

/**
 * Protection test for the `unprotected` detector.
 *
 * Refinement of the design.md spec: for `withdraw`/`burn` the natural
 * access control is a balance check on the caller — a vault withdraw
 * that requires `balances[msg.sender] >= amount` is the standard safe
 * pattern, not a missing-access-control finding. For those functions
 * only, any `require(...)` mentioning `msg.sender` counts as control.
 * For every other sensitive function the strict test applies
 * (access modifier or an explicit `msg.sender ==` check).
 */
function isProtectedSensitive(fn: FunctionInfo, body: string): boolean {
  if (hasAccessModifier(fn)) return true;
  if (/msg\.sender\s*==/.test(body)) return true;
  if (
    (fn.name === "withdraw" || fn.name === "burn" || fn.name === "emergencyWithdraw") &&
    /require\s*\([^;]*msg\.sender/.test(body)
  ) {
    return true;
  }
  return false;
}

type DetectorFn = (ctx: FileContext) => Finding[];

interface Detector {
  name: string;
  severity: Severity;
  confidence: Confidence;
  run: DetectorFn;
}

function findingFor(
  ctx: FileContext,
  detector: string,
  severity: Severity,
  confidence: Confidence,
  title: string,
  line: number,
  description: string,
  recommendation: string,
): Finding {
  return makeFinding({
    detector,
    severity,
    confidence,
    title,
    file: ctx.relpath,
    line,
    snippet: snippet(ctx, line),
    description,
    recommendation,
  });
}

// ---------------------------------------------------------------------------
// 1. reentrancy (High)
// ---------------------------------------------------------------------------

const VALUE_CALL_RE = /\.call\s*\{[^}]*\bvalue\s*:/g;
const TRANSFER_RE = /\.transfer\s*\(/g;
const SEND_RE = /\.send\s*\(/g;

function detectReentrancy(ctx: FileContext): Finding[] {
  const out: Finding[] = [];
  for (const fn of ctx.functions) {
    if (fn.kind !== "function") continue;
    const body = functionBody(fn, ctx.clean);
    const bodyBase = fn.bodyStartOffset;
    if (/nonReentrant/i.test(fn.modifiers.join(" ")) || /nonReentrant/i.test(body)) {
      continue; // reentrancy guard present
    }
    // Offsets (absolute) of value-transfer calls in this function.
    const calls: number[] = [];
    for (const re of [VALUE_CALL_RE, TRANSFER_RE, SEND_RE]) {
      for (const m of body.matchAll(re)) {
        calls.push(bodyBase + (m.index ?? 0));
      }
    }
    if (calls.length === 0) continue;
    // Offsets (absolute) of writes to contract-level state variables.
    const writes: number[] = [];
    for (const name of ctx.stateVars) {
      const writeRe = new RegExp(
        `\\b${name}\\s*(?:\\[[^\\]]*\\]\\s*)?(?:=(?!=)|\\+=|-=|\\+\\+|--)`,
        "g",
      );
      for (const m of body.matchAll(writeRe)) {
        writes.push(bodyBase + (m.index ?? 0));
      }
    }
    for (const call of calls) {
      if (writes.some((w) => w > call)) {
        const line = lineOf(ctx.clean, call);
        out.push(
          findingFor(
            ctx,
            "reentrancy",
            "High",
            "high",
            "Reentrancy: state updated after external call",
            line,
            "An external call transfers value (or control) before a contract-level state variable is updated in the same function. A malicious callee can re-enter the function and observe stale state.",
            "Apply checks-effects-interactions: update all state before the external call, or add a nonReentrant guard.",
          ),
        );
        break; // one finding per function
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 2. unchecked_call (Medium)
// ---------------------------------------------------------------------------

const LOWLEVEL_CALL_RE = /\.call\s*(?:\{[^}]*\}\s*)?\(|\.delegatecall\s*\(|\.staticcall\s*\(|\.send\s*\(/g;

function detectUncheckedCall(ctx: FileContext): Finding[] {
  const out: Finding[] = [];
  const seenLines = new Set<number>();
  for (const fn of ctx.functions) {
    const body = functionBody(fn, ctx.clean);
    const bodyBase = fn.bodyStartOffset;
    for (const m of body.matchAll(LOWLEVEL_CALL_RE)) {
      const abs = bodyBase + (m.index ?? 0);
      const stmt = statementAt(ctx.clean, abs);
      const prefix = ctx.clean.slice(stmt.start, abs);
      const checked =
        /(^|[^=!<>])=(?!=)/.test(prefix) || // assigned: `ok = addr.call(...)`
        /require\s*\(/.test(prefix) ||
        /if\s*\(/.test(prefix) ||
        /\breturn\b/.test(prefix) ||
        /assert\s*\(/.test(prefix);
      if (checked) continue;
      const line = lineOf(ctx.clean, abs);
      if (seenLines.has(line)) continue;
      seenLines.add(line);
      out.push(
        findingFor(
          ctx,
          "unchecked_call",
          "Medium",
          "high",
          "Unchecked low-level call return value",
          line,
          "A low-level call (.call/.delegatecall/.staticcall/.send) returns a success flag that is never checked. A failed call is silently ignored and execution continues as if it succeeded.",
          "Check the return value (assign it and require() it, or wrap the call in require()).",
        ),
      );
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 3. tx_origin (High)
// ---------------------------------------------------------------------------

function detectTxOrigin(ctx: FileContext): Finding[] {
  const out: Finding[] = [];
  for (const m of ctx.clean.matchAll(/\btx\.origin\b/g)) {
    const line = lineOf(ctx.clean, m.index ?? 0);
    out.push(
      findingFor(
        ctx,
        "tx_origin",
        "High",
        "high",
        "tx.origin used (phishable authorization)",
        line,
        "tx.origin identifies the original externally-owned account, not the immediate caller. Any contract in the call chain can be tricked into acting on behalf of the victim.",
        "Use msg.sender for authorization instead of tx.origin.",
      ),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// 4. selfdestruct (Critical)
// ---------------------------------------------------------------------------

function detectSelfdestruct(ctx: FileContext): Finding[] {
  const out: Finding[] = [];
  for (const m of ctx.clean.matchAll(/\b(selfdestruct|suicide)\s*\(/g)) {
    const offset = m.index ?? 0;
    const fn = enclosingFunction(ctx.functions, offset);
    if (fn) {
      const body = functionBody(fn, ctx.clean);
      if (isProtected(fn, body)) continue;
    }
    const line = lineOf(ctx.clean, offset);
    out.push(
      findingFor(
        ctx,
        "selfdestruct",
        "Critical",
        "high",
        "selfdestruct without access control",
        line,
        "selfdestruct destroys the contract and forwards its balance to an address, and it can be reached without any access control. Anyone can destroy the contract and steal its funds.",
        "Restrict selfdestruct to an owner/admin role (onlyOwner or equivalent) and consider removing it entirely.",
      ),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// 5. delegatecall (High)
// ---------------------------------------------------------------------------

function detectDelegatecall(ctx: FileContext): Finding[] {
  const out: Finding[] = [];
  for (const m of ctx.clean.matchAll(/\.delegatecall\s*\(/g)) {
    const offset = m.index ?? 0;
    const stmt = statementAt(ctx.clean, offset);
    // Receiver = identifier immediately before `.delegatecall`.
    const prefix = ctx.clean.slice(stmt.start, offset);
    const recv = prefix.match(/([A-Za-z_][A-Za-z0-9_]*)\s*$/)?.[1];
    if (recv && ctx.immutableVars.has(recv)) continue; // constant/immutable target
    if (/address\s*\(\s*this\s*\)/.test(stmt.text)) continue; // the contract itself
    const line = lineOf(ctx.clean, offset);
    out.push(
      findingFor(
        ctx,
        "delegatecall",
        "High",
        "medium",
        "delegatecall to a caller-controlled address",
        line,
        "delegatecall executes external code in this contract's context (storage, balance, msg.sender). The target address is not a hardcoded literal or an immutable/constant, so it may be attacker-controlled.",
        "Only delegatecall to a hardcoded or immutable implementation address, and validate the target before the call.",
      ),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// 6. unprotected (High)
// ---------------------------------------------------------------------------

const SENSITIVE_FUNCTIONS = new Set([
  "mint",
  "burn",
  "withdraw",
  "setOwner",
  "transferOwnership",
  "pause",
  "unpause",
  "upgrade",
  "initialize",
  "setFee",
  "setTreasury",
  "grantRole",
  "revokeRole",
  "rescue",
  "sweep",
  "drain",
  "upgradeTo",
  "setImplementation",
  "setAdmin",
  "addOwner",
  "removeOwner",
  "changeOwner",
  "setMinter",
  "setPaused",
  "emergencyWithdraw",
]);

function detectUnprotected(ctx: FileContext): Finding[] {
  const out: Finding[] = [];
  for (const fn of ctx.functions) {
    if (fn.kind !== "function") continue;
    if (!SENSITIVE_FUNCTIONS.has(fn.name)) continue;
    if (fn.visibility !== "public" && fn.visibility !== "external" && fn.visibility !== "") {
      continue; // internal/private: not directly reachable
    }
    const body = functionBody(fn, ctx.clean);
    if (isProtectedSensitive(fn, body)) continue;
    out.push(
      findingFor(
        ctx,
        "unprotected",
        "High",
        "high",
        `Unprotected sensitive function: ${fn.name}`,
        fn.startLine,
        `Function ${fn.name} is public/external, performs a sensitive action, and has no access control (no owner/admin/role modifier and no msg.sender check). Anyone can call it.`,
        "Add an access-control modifier (onlyOwner / onlyRole) or an explicit msg.sender check.",
      ),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// 7. weak_random (Medium)
// ---------------------------------------------------------------------------

const BLOCK_SOURCE_RE = /\bblock\.(timestamp|blockhash|difficulty|prevrandao)\b/g;

function detectWeakRandom(ctx: FileContext): Finding[] {
  const out: Finding[] = [];
  const seenLines = new Set<number>();
  for (const m of ctx.clean.matchAll(BLOCK_SOURCE_RE)) {
    const offset = m.index ?? 0;
    const stmt = statementAt(ctx.clean, offset);
    const lhs = stmt.text.split("=")[0] ?? "";
    const usedAsRandom =
      /keccak256/.test(stmt.text) ||
      /%/.test(stmt.text) ||
      /\b\w*(random|rand)\w*\b/i.test(lhs);
    if (!usedAsRandom) continue;
    const line = lineOf(ctx.clean, offset);
    if (seenLines.has(line)) continue;
    seenLines.add(line);
    out.push(
      findingFor(
        ctx,
        "weak_random",
        "Medium",
        "medium",
        "Weak on-chain randomness",
        line,
        "block.timestamp / blockhash / block.difficulty / block.prevrandao are predictable or miner-influenced. Using them (with keccak256 or modulo) as randomness lets an attacker bias or predict the outcome.",
        "Use a verifiable randomness source (e.g. Chainlink VRF) or commit-reveal instead of block properties.",
      ),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// 8. overflow (Medium, file-level)
// ---------------------------------------------------------------------------

function detectOverflow(ctx: FileContext): Finding[] {
  const [allows, line] = ctx.pragmaPre080;
  if (!allows) return [];
  if (/SafeMath/.test(ctx.clean)) return [];
  return [
    findingFor(
      ctx,
      "overflow",
      "Medium",
      "high",
      "Compiler version allows arithmetic overflow (pre-0.8.0)",
      line ?? 1,
      "The pragma allows a Solidity compiler older than 0.8.0, where arithmetic does not revert on overflow/underflow, and the file does not use SafeMath.",
      "Pin the pragma to ^0.8.0 or later, or use SafeMath for all arithmetic.",
    ),
  ];
}

// ---------------------------------------------------------------------------
// 9. uninit_storage (High)
// ---------------------------------------------------------------------------

const UNINIT_STORAGE_RE = /\b([A-Z][A-Za-z0-9_]*)\s+storage\s+(\w+)\s*;/g;

function detectUninitStorage(ctx: FileContext): Finding[] {
  const out: Finding[] = [];
  for (const fn of ctx.functions) {
    const body = functionBody(fn, ctx.clean);
    const bodyBase = fn.bodyStartOffset;
    for (const m of body.matchAll(UNINIT_STORAGE_RE)) {
      const line = lineOf(ctx.clean, bodyBase + (m.index ?? 0));
      out.push(
        findingFor(
          ctx,
          "uninit_storage",
          "High",
          "high",
          "Uninitialized storage pointer",
          line,
          `A storage pointer of struct type ${m[1]} is declared without an initializer. In legacy compilers it points at storage slot 0 and can overwrite other state variables.`,
          "Initialize the storage pointer explicitly (e.g. point it at a state variable) or use a memory struct.",
        ),
      );
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 10. zero_address (Low)
// ---------------------------------------------------------------------------

const ADDRESS_PARAM_RE = /\baddress(?:\s+payable)?(?:\[\])?\s+(\w+)/g;

function detectZeroAddress(ctx: FileContext): Finding[] {
  const out: Finding[] = [];
  for (const fn of ctx.functions) {
    if (fn.kind !== "function") continue;
    const body = functionBody(fn, ctx.clean);
    const bodyBase = fn.bodyStartOffset;
    const params = [...fn.params.matchAll(ADDRESS_PARAM_RE)].map((m) => m[1]);
    for (const param of params) {
      const zeroCheck = new RegExp(
        `\\b${param}\\s*!=\\s*address\\(0\\)|require\\s*\\(\\s*${param}\\s*==\\s*address\\(0\\)`,
      );
      if (zeroCheck.test(body)) continue;
      // Usage 1: assigned to a state variable.
      let usageOffset: number | null = null;
      for (const sv of ctx.stateVars) {
        const assignRe = new RegExp(
          `\\b${sv}\\s*(?:\\[[^\\]]*\\]\\s*)?=\\s*[^;=]*\\b${param}\\b`,
        );
        const m = assignRe.exec(body);
        if (m) {
          usageOffset = bodyBase + (m.index ?? 0);
          break;
        }
      }
      // Usage 2: transfer/call recipient.
      if (usageOffset === null) {
        const recvRe = new RegExp(
          `\\b${param}\\s*\\.(transfer|send)\\s*\\(|\\b${param}\\s*\\.call\\s*\\{|\\btransfer\\s*\\(\\s*${param}\\b`,
        );
        const m = recvRe.exec(body);
        if (m) usageOffset = bodyBase + (m.index ?? 0);
      }
      if (usageOffset === null) continue;
      out.push(
        findingFor(
          ctx,
          "zero_address",
          "Low",
          "medium",
          `Missing zero-address check for parameter ${param}`,
          lineOf(ctx.clean, usageOffset),
          `Address parameter ${param} is used as a state-variable value or transfer recipient without checking it against address(0). Funds or ownership can be sent to the burn address by mistake.`,
          `Add require(${param} != address(0)) at the start of the function.`,
        ),
      );
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

export const DETECTORS: Detector[] = [
  { name: "reentrancy", severity: "High", confidence: "high", run: detectReentrancy },
  { name: "unchecked_call", severity: "Medium", confidence: "high", run: detectUncheckedCall },
  { name: "tx_origin", severity: "High", confidence: "high", run: detectTxOrigin },
  { name: "selfdestruct", severity: "Critical", confidence: "high", run: detectSelfdestruct },
  { name: "delegatecall", severity: "High", confidence: "medium", run: detectDelegatecall },
  { name: "unprotected", severity: "High", confidence: "high", run: detectUnprotected },
  { name: "weak_random", severity: "Medium", confidence: "medium", run: detectWeakRandom },
  { name: "overflow", severity: "Medium", confidence: "high", run: detectOverflow },
  { name: "uninit_storage", severity: "High", confidence: "high", run: detectUninitStorage },
  { name: "zero_address", severity: "Low", confidence: "medium", run: detectZeroAddress },
];

/** Run all detectors on one file context. Findings are NOT ID-assigned here. */
export function runAllDetectors(ctx: FileContext): Finding[] {
  const out: Finding[] = [];
  for (const d of DETECTORS) {
    out.push(...d.run(ctx));
  }
  return out;
}

/** Convenience: audit one Solidity source string. */
export function auditSourceText(
  relpath: string,
  source: string,
): { ctx: FileContext; findings: Finding[] } {
  const ctx = createFileContext(relpath, source);
  return { ctx, findings: runAllDetectors(ctx) };
}
