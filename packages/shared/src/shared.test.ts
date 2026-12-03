import { describe, expect, it } from "vitest";
import { AGENT_ROLES, ChatMessageSchema, DEFAULT_TEAM } from "./index.js";

describe("DEFAULT_TEAM", () => {
  it("contient un agent par rôle, avec des identifiants uniques", () => {
    expect(DEFAULT_TEAM.map((a) => a.role).sort()).toEqual([...AGENT_ROLES].sort());
    expect(new Set(DEFAULT_TEAM.map((a) => a.id)).size).toBe(DEFAULT_TEAM.length);
  });

  it("donne au moins une compétence à chaque agent", () => {
    for (const agent of DEFAULT_TEAM) expect(agent.skills.length).toBeGreaterThan(0);
  });
});

describe("ChatMessageSchema", () => {
  const base = {
    id: "3f1c2b8e-6a4d-4c3e-9b1a-2d5e7f8a9b0c",
    projectId: "p1",
    channel: "general",
    content: "Bonjour l'équipe",
    createdAt: "2026-12-03T10:00:00.000Z",
    taskId: null,
  };

  it("accepte un message d'agent valide", () => {
    const msg = { ...base, from: { kind: "agent", id: "byte", role: "backend-dev" } };
    expect(ChatMessageSchema.parse(msg)).toEqual(msg);
  });

  it("refuse un rôle d'agent inconnu", () => {
    const msg = { ...base, from: { kind: "agent", id: "x", role: "chef" } };
    expect(ChatMessageSchema.safeParse(msg).success).toBe(false);
  });
});
