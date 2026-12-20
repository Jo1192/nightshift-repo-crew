// Deterministic repo checks. The agents explain and review these facts;
// they never invent findings, so every line in the morning report is traceable.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export function readmeScripts(readme) {
  const found = new Set();
  for (const m of readme.matchAll(/npm run ([A-Za-z0-9:_-]+)/g)) found.add(m[1]);
  return [...found].sort((a, b) => a.localeCompare(b));
}

export function scanRepo(dir) {
  const readmePath = join(dir, "README.md");
  const pkgPath = join(dir, "package.json");
  const readme = existsSync(readmePath) ? readFileSync(readmePath, "utf8") : "";
  const pkg = existsSync(pkgPath) ? JSON.parse(readFileSync(pkgPath, "utf8")) : {};
  const scripts = Object.keys(pkg.scripts || {}).sort((a, b) => a.localeCompare(b));
  const documented = readmeScripts(readme);
  const missingScripts = documented.filter((s) => !scripts.includes(s));
  const undocumentedScripts = scripts.filter((s) => !documented.includes(s));
  const brokenLinks = [];
  for (const m of readme.matchAll(/\]\((?!https?:|#|mailto:)([^)\s]+)\)/g)) {
    const [target] = m[1].split("#");
    if (target && !existsSync(join(dir, target))) brokenLinks.push(target);
  }
  let todoCount = 0;
  const walk = (d, depth) => {
    if (depth > 4) return;
    for (const name of readdirSync(d)) {
      if (name === "node_modules" || name === ".git" || name === "runs") continue;
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p, depth + 1);
      else if (/\.(mjs|js|ts|md)$/.test(name)) {
        todoCount += (readFileSync(p, "utf8").match(/\b(TODO|FIXME)\b/g) || []).length;
      }
    }
  };
  walk(dir, 0);
  return {
    target: dir,
    documentedScripts: documented,
    packageScripts: scripts,
    missingScripts,
    undocumentedScripts,
    brokenLinks: [...new Set(brokenLinks)].sort((a, b) => a.localeCompare(b)),
    todoCount,
    hasLicense: existsSync(join(dir, "LICENSE")),
    hasReadme: Boolean(readme)
  };
}

export function factsLine(scan) {
  const list = (a) => (a.length ? a.join(", ") : "none");
  return [
    `Missing scripts: ${list(scan.missingScripts)}`,
    `Undocumented scripts: ${list(scan.undocumentedScripts)}`,
    `Broken relative links: ${list(scan.brokenLinks)}`,
    `TODO/FIXME markers: ${scan.todoCount}`,
    `README present: ${scan.hasReadme}; LICENSE present: ${scan.hasLicense}`
  ].join("\n");
}
