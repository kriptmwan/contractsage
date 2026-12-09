import { test } from "node:test";
import assert from "node:assert/strict";

import {
  collectImmutableVars,
  collectStateVars,
  createFileContext,
  iterFunctions,
  pragmaAllowsPre080,
  stripCommentsAndStrings,
} from "../src/engine/solidity";

test("strip: comments and strings are blanked, lines preserved", () => {
  const src = [
    "contract A {",
    '  string s = "selfdestruct"; // selfdestruct here',
    "  /* multi",
    "     line selfdestruct */",
    "  function f() public {",
    "    selfdestruct(payable(msg.sender));",
    "  }",
    "}",
  ].join("\n");
  const clean = stripCommentsAndStrings(src);
  // The word inside the string / comments is gone…
  assert.equal(clean.includes("selfdestruct"), true); // only the real one remains
  assert.equal((clean.match(/selfdestruct/g) ?? []).length, 1);
  // …and line numbers are unchanged.
  assert.equal(clean.split("\n").length, src.split("\n").length);
  assert.equal(clean.split("\n")[5].trim(), "selfdestruct(payable(msg.sender));");
});

test("iterFunctions: visibility, modifiers, kinds", () => {
  const src = [
    "contract A {",
    "  function withdraw(uint256 a) public nonReentrant { }",
    "  function mint(address to) external onlyOwner { }",
    "  constructor() { }",
    "  fallback() external payable { }",
    "  receive() external payable { }",
    "}",
  ].join("\n");
  const fns = iterFunctions(stripCommentsAndStrings(src));
  assert.equal(fns.length, 5);
  const withdraw = fns.find((f) => f.name === "withdraw");
  assert.equal(withdraw?.visibility, "public");
  assert.deepEqual(withdraw?.modifiers, ["nonReentrant"]);
  const mint = fns.find((f) => f.name === "mint");
  assert.equal(mint?.visibility, "external");
  assert.deepEqual(mint?.modifiers, ["onlyOwner"]);
  assert.equal(fns.find((f) => f.kind === "constructor")?.name, "constructor");
  assert.equal(fns.find((f) => f.kind === "fallback")?.name, "fallback");
  assert.equal(fns.find((f) => f.kind === "receive")?.name, "receive");
});

test("collectStateVars: contract-level vars only, not locals", () => {
  const src = [
    "contract A {",
    "  uint256 public totalSupply;",
    "  mapping(address => uint256) public balances;",
    "  address private owner;",
    "  function f() public {",
    "    uint256 local = 1;",
    "    balances[msg.sender] = local;",
    "  }",
    "}",
  ].join("\n");
  const ctx = createFileContext("A.sol", src);
  assert.deepEqual(
    [...ctx.stateVars].sort(),
    ["balances", "owner", "totalSupply"],
  );
});

test("collectImmutableVars: constant and immutable names", () => {
  const src = [
    "contract A {",
    "  address public immutable implementation;",
    "  uint256 public constant FEE = 10;",
    "  address public owner;",
    "}",
  ].join("\n");
  const clean = stripCommentsAndStrings(src);
  assert.deepEqual(
    [...collectImmutableVars(clean)].sort(),
    ["FEE", "implementation"],
  );
});

test("pragmaAllowsPre080: common ranges", () => {
  const check = (pragma: string): boolean =>
    pragmaAllowsPre080(`pragma solidity ${pragma};`)[0];
  assert.equal(check("^0.7.6"), true);
  assert.equal(check("0.7.6"), true);
  assert.equal(check("^0.8.0"), false);
  assert.equal(check(">=0.8.0"), false);
  assert.equal(check("0.8.19"), false);
  // Compound and upper-bound-only ranges admit 0.7.x (Python spec had
  // false negatives here; the TS port evaluates the range correctly).
  assert.equal(check(">=0.6.0 <0.9.0"), true);
  assert.equal(check("<0.9.0"), true);
  assert.equal(check("<0.8.1"), true);
  assert.equal(check("<=0.8.0"), true);
});
