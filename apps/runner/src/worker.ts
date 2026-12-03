import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Job } from "@agent-forge/shared";
import type { Orchestrator } from "./client.js";
import type { AgentExecutor, ExecutionResult } from "./executor.js";

export interface WorkerOptions {
  workspaceDir: string;
  pollIntervalMs: number;
  log?: (line: string) => void;
  now?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

export type TickResult = "idle" | "ran" | "paused";

const defaultSleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

/** Boucle du runner : demande une tâche, fait travailler l'agent, rend compte, recommence. */
export class Worker {
  private pausedUntil = 0;
  private readonly log: (line: string) => void;
  private readonly now: () => number;
  private readonly sleep: (ms: number, signal: AbortSignal) => Promise<void>;

  constructor(
    private readonly orchestrator: Orchestrator,
    private readonly executor: AgentExecutor,
    private readonly options: WorkerOptions,
  ) {
    this.log = options.log ?? ((line) => console.log(line));
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? defaultSleep;
  }

  /** Fin de la pause imposée par une limite de quota (0 s'il n'y en a pas). */
  get pauseEndsAt(): number {
    return this.pausedUntil;
  }

  async tick(signal: AbortSignal): Promise<TickResult> {
    if (this.now() < this.pausedUntil) return "paused";
    const job = await this.orchestrator.claimJob();
    if (!job) return "idle";
    await this.execute(job, signal);
    return "ran";
  }

  async start(signal: AbortSignal): Promise<void> {
    let failures = 0;
    while (!signal.aborted) {
      try {
        const result = await this.tick(signal);
        failures = 0;
        if (result === "idle") await this.sleep(this.options.pollIntervalMs, signal);
        if (result === "paused") await this.sleep(this.pausedUntil - this.now(), signal);
      } catch (err) {
        failures += 1;
        const delay = Math.min(this.options.pollIntervalMs * 2 ** failures, 5 * 60_000);
        this.log(
          `Erreur : ${(err as Error).message}. Nouvel essai dans ${Math.round(delay / 1000)} s.`,
        );
        await this.sleep(delay, signal);
      }
    }
  }

  private async execute(job: Job, signal: AbortSignal): Promise<void> {
    const cwd = join(this.options.workspaceDir, job.project.id);
    await mkdir(cwd, { recursive: true });
    this.log(`▶ ${job.agentId} : « ${job.task.title} » (${job.project.name})`);

    // Les messages partent dans l'ordre, sans bloquer l'agent ; une erreur d'envoi est seulement notée.
    let outbox = Promise.resolve();
    const onText = (text: string) => {
      outbox = outbox
        .then(() => this.orchestrator.postMessage(job.run.id, text))
        .catch((err) => this.log(`Message non publié : ${(err as Error).message}`));
    };

    let result: ExecutionResult;
    try {
      result = await this.executor.run(job, { cwd, signal, onText });
    } catch (err) {
      result = signal.aborted
        ? { outcome: "interrupted" }
        : { outcome: "failed", error: (err as Error).message };
    }
    await outbox;

    const { retryAt, ...report } = result;
    await this.orchestrator.finishRun(job.run.id, report);
    this.log(`■ ${job.agentId} : ${result.outcome}${result.error ? ` (${result.error})` : ""}`);

    if (result.outcome === "rate_limited") {
      this.pausedUntil = retryAt?.getTime() ?? this.now() + 15 * 60_000;
      this.log(`Pause jusqu'à ${new Date(this.pausedUntil).toLocaleString()}.`);
    }
  }
}
