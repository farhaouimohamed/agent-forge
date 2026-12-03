import { mkdtemp, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { AgentRun, FinishRunInput, Job } from "@agent-forge/shared";
import type { Orchestrator } from "./client.js";
import type { AgentExecutor, ExecutionResult } from "./executor.js";
import { makeJob } from "./test-fixtures.js";
import { Worker } from "./worker.js";

class FakeOrchestrator implements Orchestrator {
  jobs: Job[] = [];
  messages: string[] = [];
  finished: FinishRunInput[] = [];
  async claimJob() {
    return this.jobs.shift() ?? null;
  }
  async postMessage(_runId: string, content: string) {
    this.messages.push(content);
  }
  async finishRun(_runId: string, result: FinishRunInput) {
    this.finished.push(result);
    return {} as AgentRun;
  }
}

const executorReturning = (result: ExecutionResult, texts: string[] = []): AgentExecutor => ({
  async run(_job, ctx) {
    texts.forEach((t) => ctx.onText(t));
    return result;
  },
});

let workspaceDir: string;
let clock: number;
const signal = new AbortController().signal;

beforeEach(async () => {
  workspaceDir = await mkdtemp(join(tmpdir(), "af-runner-"));
  clock = Date.parse("2026-12-03T10:00:00Z");
});

function makeWorker(orchestrator: Orchestrator, executor: AgentExecutor) {
  return new Worker(orchestrator, executor, {
    workspaceDir,
    pollIntervalMs: 1000,
    log: () => {},
    now: () => clock,
  });
}

describe("Worker", () => {
  it("reste au repos quand aucune tâche n'attend", async () => {
    const worker = makeWorker(new FakeOrchestrator(), executorReturning({ outcome: "succeeded" }));
    expect(await worker.tick(signal)).toBe("idle");
  });

  it("publie les messages de l'agent puis rend compte, dans l'espace du projet", async () => {
    const orchestrator = new FakeOrchestrator();
    const job = makeJob();
    orchestrator.jobs.push(job);
    const result = {
      outcome: "succeeded" as const,
      summary: "Fait",
      sessionId: "s1",
      costUsd: 0.1,
    };
    const worker = makeWorker(orchestrator, executorReturning(result, ["Je lis le code", "Fini"]));

    expect(await worker.tick(signal)).toBe("ran");
    expect(orchestrator.messages).toEqual(["Je lis le code", "Fini"]);
    expect(orchestrator.finished).toEqual([result]);
    expect((await stat(join(workspaceDir, job.project.id))).isDirectory()).toBe(true);
  });

  it("se met en pause jusqu'à la levée de la limite de quota", async () => {
    const orchestrator = new FakeOrchestrator();
    orchestrator.jobs.push(makeJob(), makeJob());
    const retryAt = new Date(clock + 60_000);
    const worker = makeWorker(
      orchestrator,
      executorReturning({ outcome: "rate_limited", retryAt }),
    );

    await worker.tick(signal);
    expect(orchestrator.finished).toEqual([{ outcome: "rate_limited" }]);
    expect(worker.pauseEndsAt).toBe(retryAt.getTime());
    expect(await worker.tick(signal)).toBe("paused");

    clock += 60_000;
    expect(await worker.tick(signal)).toBe("ran");
  });

  it("signale un échec quand l'exécuteur lève une erreur", async () => {
    const orchestrator = new FakeOrchestrator();
    orchestrator.jobs.push(makeJob());
    const worker = makeWorker(orchestrator, {
      run: async () => {
        throw new Error("Claude injoignable");
      },
    });
    await worker.tick(signal);
    expect(orchestrator.finished).toEqual([{ outcome: "failed", error: "Claude injoignable" }]);
  });
});
