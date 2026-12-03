import type { Job } from "@agent-forge/shared";

export interface ExecutionResult {
  outcome: "succeeded" | "failed" | "rate_limited" | "interrupted";
  summary?: string;
  error?: string;
  sessionId?: string;
  costUsd?: number;
  numTurns?: number;
  /** Quand réessayer après une limite de quota, si l'API l'indique. */
  retryAt?: Date;
}

export interface ExecutionContext {
  /** Dossier de travail du projet sur la machine de l'utilisateur. */
  cwd: string;
  signal: AbortSignal;
  /** Appelé pour chaque message texte de l'agent, à publier dans la discussion du projet. */
  onText(text: string): void;
}

/** Fait travailler un agent sur une tâche. */
export interface AgentExecutor {
  run(job: Job, ctx: ExecutionContext): Promise<ExecutionResult>;
}

/** Exécuteur de démonstration : n'appelle pas Claude, utile pour tester l'installation. */
export class DryRunExecutor implements AgentExecutor {
  async run(job: Job, ctx: ExecutionContext): Promise<ExecutionResult> {
    ctx.onText(`[dry-run] ${job.agentId} a reçu la tâche « ${job.task.title} ».`);
    return { outcome: "succeeded", summary: "Exécution de démonstration, aucun appel à Claude." };
  }
}
