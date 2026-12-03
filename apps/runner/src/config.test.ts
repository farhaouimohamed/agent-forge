import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

describe("loadConfig", () => {
  it("utilise l'URL locale par défaut", () => {
    expect(loadConfig({}).orchestratorUrl).toBe("http://localhost:4000");
  });

  it("refuse une URL invalide", () => {
    expect(() => loadConfig({ AGENT_FORGE_URL: "pas une url" })).toThrow(/invalide/);
  });
});
