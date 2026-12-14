import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Licences the image may redistribute alongside Apache-2.0 code, with their notices.
const ALLOWED = new Set([
  "0BSD",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "MIT",
  "MIT OR Apache-2.0",
]);
const LICENSE_FILE = /^(licen[cs]e|copying)/i;

const root = path.resolve(import.meta.dirname, "..");
const notices = fs.readFileSync(path.join(root, "THIRD-PARTY-NOTICES.md"), "utf8");

type Manifest = {
  name: string;
  version: string;
  license?: unknown;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};
type Found = { manifest: Manifest; dir: string };

const readManifest = (dir: string): Manifest =>
  JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")) as Manifest;

// Node's lookup: each ancestor's node_modules, skipping ancestors that are node_modules folders.
function locate(from: string, name: string): string | undefined {
  for (let dir = from; ; dir = path.dirname(dir)) {
    if (path.basename(dir) !== "node_modules") {
      const candidate = path.join(dir, "node_modules", name);
      if (fs.existsSync(path.join(candidate, "package.json"))) return fs.realpathSync(candidate);
    }
    if (path.dirname(dir) === dir) return undefined;
  }
}

/** Every package the production dependencies pull in, as the runtime image installs them. */
function productionPackages(): Found[] {
  const found = new Map<string, Found>();
  const queue: Found[] = [{ manifest: readManifest(root), dir: root }];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const { manifest, dir } = next;
    const names = Object.keys({
      ...manifest.dependencies,
      ...manifest.optionalDependencies,
      ...(dir === root ? {} : manifest.peerDependencies),
    });
    for (const name of names) {
      const location = locate(dir, name);
      if (location === undefined || found.has(location)) continue;
      const entry = { manifest: readManifest(location), dir: location };
      found.set(location, entry);
      queue.push(entry);
    }
  }
  return [...found.values()];
}

const packages = productionPackages();
const label = ({ manifest }: Found) => `${manifest.name}@${manifest.version}`;

describe("production dependency licences", () => {
  it("finds the production dependencies and theirs", () => {
    const names = packages.map(({ manifest }) => manifest.name);
    expect(names).toEqual(expect.arrayContaining(["hono", "drizzle-orm", "pino", "sonic-boom"]));
    expect(names).not.toContain("vitest");
  });

  it("uses only licences the image may redistribute", () => {
    const disallowed = packages
      .filter(({ manifest }) => !ALLOWED.has(String(manifest.license)))
      .map((entry) => `${label(entry)}: ${String(entry.manifest.license)}`);
    expect(disallowed).toEqual([]);
  });

  it("ships each licence text, or carries it in THIRD-PARTY-NOTICES.md", () => {
    const uncovered = packages
      .filter(({ dir }) => !fs.readdirSync(dir).some((file) => LICENSE_FILE.test(file)))
      .filter(({ manifest }) => !notices.includes(`\`${manifest.name}\``))
      .map(label);
    expect(uncovered).toEqual([]);
  });
});
