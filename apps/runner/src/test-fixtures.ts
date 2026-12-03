import type { Job } from "@agent-forge/shared";

const now = "2026-12-03T10:00:00.000Z";
const projectId = "11111111-1111-4111-8111-111111111111";
const taskId = "22222222-2222-4222-8222-222222222222";

export function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    agentId: "byte",
    previousSessionId: null,
    project: { id: projectId, name: "Boutique", description: "Vente de livres", createdAt: now },
    task: {
      id: taskId,
      projectId,
      title: "API panier",
      description: "Ajouter, retirer, lister",
      status: "in-progress",
      assignee: { kind: "agent", id: "byte" },
      createdAt: now,
      updatedAt: now,
    },
    run: {
      id: "33333333-3333-4333-8333-333333333333",
      taskId,
      projectId,
      agentId: "byte",
      runnerId: "44444444-4444-4444-8444-444444444444",
      status: "running",
      sessionId: null,
      summary: null,
      error: null,
      costUsd: null,
      numTurns: null,
      startedAt: now,
      finishedAt: null,
    },
    ...overrides,
  };
}
