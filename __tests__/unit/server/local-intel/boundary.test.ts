import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/**
 * The wall around local-intel (rule 1 of `.cursor/rules/local-intel-provider-adapter.mdc`). ESLint blocks the `@/`
 * aliases; this test also resolves relative imports exactly, so `../../../auth` cannot slip through, and it checks that
 * vendor names stay inside `providers/` and the factory.
 */
const MODULE_ROOT = path.resolve(__dirname, "../../../../src/server/local-intel");
const ALLOWED_PACKAGES = new Set(["zod", "server-only"]);
/** Map-reading libraries: allowed only inside the one provider folder that draws base maps, nowhere else in the module. */
const MAP_PROVIDER_DIR = path.join(MODULE_ROOT, "providers", "protomaps");
const MAP_PROVIDER_PACKAGES = new Set(["pmtiles", "@mapbox/vector-tile", "pbf"]);
const SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return full.endsWith(".ts") ? [full] : [];
  });
}

/** Removes comments so a word in prose is not mistaken for code. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const files = sourceFiles(MODULE_ROOT);

describe("local-intel boundary", () => {
  it("finds the module's files", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it.each(files.map((f) => [path.relative(MODULE_ROOT, f), f]))("%s imports nothing from outside the module", (_name, file) => {
    const source = readFileSync(file, "utf8");
    const outside: string[] = [];
    for (const match of source.matchAll(SPECIFIER)) {
      const specifier = match[1];
      if (specifier.startsWith(".")) {
        const resolved = path.resolve(path.dirname(file), specifier);
        if (resolved !== MODULE_ROOT && !resolved.startsWith(MODULE_ROOT + path.sep)) outside.push(specifier);
      } else if (specifier.startsWith("@/generated/prisma")) {
        // Rule 1 allows the generated Prisma types, and only as types: the app's own instance is never imported.
        const typeOnly = new RegExp(`import\\s+type\\s[^;]*from\\s+["']${specifier.replace(/[/.]/g, "\\$&")}["']`).test(source);
        if (!typeOnly) outside.push(`${specifier} (must be a type-only import)`);
      } else if (specifier.startsWith("@/")) {
        outside.push(specifier);
      } else if (MAP_PROVIDER_PACKAGES.has(specifier) && file.startsWith(MAP_PROVIDER_DIR + path.sep)) {
        // The narrow exception: these three packages, and only for the file that reads and draws map tiles.
      } else if (!ALLOWED_PACKAGES.has(specifier.split("/")[0]) && !specifier.startsWith("node:")) {
        outside.push(specifier);
      }
    }
    expect(outside).toEqual([]);
  });

  it("keeps vendor names inside providers/ and the factory (rule 9)", () => {
    const offenders = files
      .filter((f) => !f.startsWith(path.join(MODULE_ROOT, "providers") + path.sep) && path.basename(f) !== "factory.ts")
      .filter((f) => /dataforseo|protomaps|pmtiles/i.test(stripComments(readFileSync(f, "utf8"))))
      .map((f) => path.relative(MODULE_ROOT, f));
    expect(offenders).toEqual([]);
  });

  it("keeps host-app nouns out of the module's code (rule 2)", () => {
    const nouns = /\b(Business|Organization|Organisation|Location|Review|Action)\b/;
    const offenders = files
      .filter((f) => nouns.test(stripComments(readFileSync(f, "utf8")).replace(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g, "")))
      .map((f) => path.relative(MODULE_ROOT, f));
    expect(offenders).toEqual([]);
  });

  it("keeps vendor field names out of the ports (rule 7)", () => {
    const vendorWords = /\b(rank_group|rank_absolute|se_domain|location_code|location_coordinate|task_post|task_get|place_id|status_code|votes_count|language_code|login|password)\b/;
    const ports = files.filter((f) => f.startsWith(path.join(MODULE_ROOT, "ports") + path.sep));
    expect(ports.length).toBeGreaterThan(3);
    const offenders = ports.filter((f) => vendorWords.test(stripComments(readFileSync(f, "utf8")))).map((f) => path.relative(MODULE_ROOT, f));
    expect(offenders).toEqual([]);
  });

  it("calls the network from nowhere but the fetch transport and the factory (rule 5)", () => {
    const callers = files
      .filter((f) => /\bfetch\s*\(|\btypeof fetch\b|globalThis\.fetch|XMLHttpRequest/.test(stripComments(readFileSync(f, "utf8"))))
      .map((f) => path.relative(MODULE_ROOT, f).split(path.sep).join("/"));
    expect(callers.sort()).toEqual(["factory.ts", "providers/dataforseo/fetch-transport.ts"].sort());
  });

  it("holds no 'Math.random' or clock reads in core, so it stays pure and testable", () => {
    const core = files.filter((f) => f.startsWith(path.join(MODULE_ROOT, "core") + path.sep));
    const impure = core.filter((f) => /Math\.random\(|Date\.now\(|new Date\(\)|process\.env|\bfetch\(/.test(stripComments(readFileSync(f, "utf8"))));
    expect(impure.map((f) => path.relative(MODULE_ROOT, f))).toEqual([]);
  });
});
