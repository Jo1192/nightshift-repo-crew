import assert from "node:assert";
import { describe, it } from "node:test";
import { readmeScripts, scanRepo } from "../src/scan.mjs";

describe("readmeScripts", () => {
  it("extracts npm run script names from README text, sorted", () => {
    assert.deepStrictEqual(readmeScripts("run `npm run build` then npm run test:unit"), ["build", "test:unit"]);
  });
});

describe("scanRepo", () => {
  const scan = scanRepo("sample-service");

  it("flags scripts the README documents but package.json lacks", () => {
    assert.deepStrictEqual(scan.missingScripts, ["demo"]);
  });

  it("flags package.json scripts the README never documents", () => {
    assert.ok(scan.undocumentedScripts.includes("demo:local"));
  });

  it("flags broken relative links", () => {
    assert.deepStrictEqual(scan.brokenLinks, ["docs/guide.md"]);
  });

  it("detects the README", () => {
    assert.strictEqual(scan.hasReadme, true);
  });
});
