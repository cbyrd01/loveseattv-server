import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const config = read("home-assistant/loveseattv/config.yaml");
const hasLine = (text: string, line: string): boolean =>
  new RegExp(`^${line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "m").test(text);

describe("the Home Assistant app config", () => {
  it("carries the package version", () => {
    const { version } = JSON.parse(read("package.json")) as { version: string };
    expect(hasLine(config, `version: "${version}"`)).toBe(true);
  });

  it.each([
    "name: LoveseatTV",
    "slug: loveseattv",
    "image: ghcr.io/cbyrd01/loveseattv-server-ha",
    "init: true",
    "backup: cold",
    "stage: experimental",
  ])("has the line %s", (line) => {
    expect(hasLine(config, line)).toBe(true);
  });

  it("has no ingress keys", () => {
    expect(config).not.toMatch(/^ingress/m);
  });

  it("asks for no Home Assistant API access until the server uses it", () => {
    expect(config).not.toMatch(/^homeassistant_api/m);
  });

  it("names the repository", () => {
    const repository = read("repository.yaml");
    expect(hasLine(repository, "name: LoveseatTV")).toBe(true);
    expect(hasLine(repository, "url: https://github.com/cbyrd01/loveseattv-server")).toBe(true);
  });
});
