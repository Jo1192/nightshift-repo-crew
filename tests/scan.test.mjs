import assert from "node:assert";
import { readmeScripts, scanRepo } from "../src/scan.mjs";
assert.deepStrictEqual(readmeScripts("run `npm run build` then npm run test:unit"), ["build", "test:unit"]);
const scan = scanRepo("sample-service");
assert.deepStrictEqual(scan.missingScripts, ["demo"]);
assert.ok(scan.undocumentedScripts.includes("demo:local"));
assert.deepStrictEqual(scan.brokenLinks, ["docs/guide.md"]);
assert.strictEqual(scan.hasReadme, true);
console.log("scan tests PASS (5 assertions)");
