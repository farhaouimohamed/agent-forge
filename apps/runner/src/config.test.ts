import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

const base = { AGENT_FORGE_TOKEN: "afr_x", ANTHROPIC_API_KEY: "sk-ant-test" };

describe("loadConfig", () => {
  it("applique les valeurs par défaut", () => {
    expect(loadConfig(base)).toMatchObject({
      orchestratorUrl: "http://localhost:4000",
      executor: "claude",
      model: "claude-opus-5-5",
      effort: "high",
      pollIntervalMs: 5000,
    });
  });

  it("exige le jeton du runner et une URL valide", () => {
    expect(() => loadConfig({ ANTHROPIC_API_KEY: "k" })).toThrow(/AGENT_FORGE_TOKEN/);
    expect(() => loadConfig({ ...base, AGENT_FORGE_URL: "pas une url" })).toThrow(/invalide/);
  });

  it("exige une clé API ou un fournisseur cloud, jamais l'abonnement claude.ai", () => {
    expect(() => loadConfig({ AGENT_FORGE_TOKEN: "afr_x" })).toThrow(/ANTHROPIC_API_KEY/);
    expect(loadConfig({ AGENT_FORGE_TOKEN: "afr_x", CLAUDE_CODE_USE_BEDROCK: "1" }).executor).toBe(
      "claude",
    );
  });

  it("n'exige pas de clé en mode démonstration", () => {
    expect(
      loadConfig({ AGENT_FORGE_TOKEN: "afr_x", AGENT_FORGE_EXECUTOR: "dry-run" }).executor,
    ).toBe("dry-run");
  });

  it("refuse un effort ou un intervalle invalide", () => {
    expect(() => loadConfig({ ...base, AGENT_FORGE_EFFORT: "extrême" })).toThrow(/EFFORT/);
    expect(() => loadConfig({ ...base, AGENT_FORGE_POLL_MS: "-1" })).toThrow(/POLL_MS/);
  });
});
