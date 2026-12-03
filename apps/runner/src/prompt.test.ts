import { describe, expect, it } from "vitest";
import { makeJob } from "./test-fixtures.js";
import { buildSystemPromptAppend, buildTaskPrompt, findAgent } from "./prompt.js";

describe("prompts", () => {
  it("présente l'agent, son rôle et ses compétences", () => {
    const text = buildSystemPromptAppend(findAgent("sentinel"));
    expect(text).toContain("Sentinel, Revue de PR");
    expect(text).toContain("revue de code");
  });

  it("décrit le projet et la tâche", () => {
    const text = buildTaskPrompt(makeJob());
    expect(text).toContain("Projet : Boutique");
    expect(text).toContain("Tâche : API panier");
    expect(text).toContain("Ajouter, retirer, lister");
  });

  it("refuse un agent inconnu", () => {
    expect(() => findAgent("inconnu")).toThrow(/inconnu/);
  });
});
