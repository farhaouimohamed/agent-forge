import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import {
  CreateRunnerInputSchema,
  DEFAULT_TEAM,
  FinishRunInputSchema,
  RunMessageInputSchema,
  type AgentRun,
  type ChatMessage,
  type Job,
  type Runner,
  type Task,
} from "@agent-forge/shared";
import type { Db } from "./db/client.js";
import { agentRuns, runners, tasks } from "./db/schema.js";
import { NotFoundError, Store, ValidationError } from "./store.js";

export class UnauthorizedError extends Error {}
export class ConflictError extends Error {}

const TOKEN_PREFIX = "afr_";
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

type RunnerRow = typeof runners.$inferSelect;
type RunRow = typeof agentRuns.$inferSelect;

const toRunner = (r: RunnerRow): Runner => ({
  id: r.id,
  name: r.name,
  createdAt: r.createdAt.toISOString(),
  lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
});

const toRun = (r: RunRow): AgentRun => ({
  ...r,
  startedAt: r.startedAt.toISOString(),
  finishedAt: r.finishedAt?.toISOString() ?? null,
});

/** Appairage des runners, attribution des tâches aux agents et suivi des exécutions. */
export class RunnerService {
  constructor(
    private readonly db: Db,
    private readonly store: Store,
  ) {}

  /** Crée un runner et renvoie son jeton, affiché une seule fois. */
  async createRunner(input: unknown): Promise<{ runner: Runner; token: string }> {
    const { name } = CreateRunnerInputSchema.parse(input);
    const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
    const [row] = await this.db
      .insert(runners)
      .values({ name, tokenHash: hashToken(token) })
      .returning();
    return { runner: toRunner(row!), token };
  }

  async listRunners(): Promise<Runner[]> {
    const rows = await this.db.select().from(runners).orderBy(asc(runners.createdAt));
    return rows.map(toRunner);
  }

  /** Identifie un runner à partir de son jeton et note sa dernière activité. */
  async authenticate(token: string | undefined): Promise<Runner> {
    if (!token?.startsWith(TOKEN_PREFIX)) throw new UnauthorizedError("Jeton de runner invalide");
    const [row] = await this.db
      .update(runners)
      .set({ lastSeenAt: new Date() })
      .where(eq(runners.tokenHash, hashToken(token)))
      .returning();
    if (!row) throw new UnauthorizedError("Jeton de runner invalide");
    return toRunner(row);
  }

  /**
   * Attribue au runner la plus ancienne tâche « à faire » assignée à un agent.
   * Le verrou `FOR UPDATE SKIP LOCKED` garantit qu'une tâche n'est prise que par un seul runner.
   */
  async claimJob(runnerId: string): Promise<{ job: Job; task: Task } | null> {
    await this.recoverOrphanedRuns(runnerId);
    const claimed = await this.db.transaction(async (tx) => {
      const [candidate] = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.status, "todo"), sql`${tasks.assignee}->>'kind' = 'agent'`))
        .orderBy(asc(tasks.createdAt))
        .limit(1)
        .for("update", { skipLocked: true });
      if (!candidate) return null;

      const [task] = await tx
        .update(tasks)
        .set({ status: "in-progress", updatedAt: new Date() })
        .where(eq(tasks.id, candidate.id))
        .returning();
      const agentId = task!.assignee!.id;
      const [run] = await tx
        .insert(agentRuns)
        .values({ taskId: task!.id, projectId: task!.projectId, agentId, runnerId })
        .returning();
      return { taskId: task!.id, run: run! };
    });
    if (!claimed) return null;

    const task = await this.store.getTask(claimed.taskId);
    const project = await this.store.getProject(task.projectId);
    const [previous] = await this.db
      .select({ sessionId: agentRuns.sessionId })
      .from(agentRuns)
      .where(
        and(
          eq(agentRuns.projectId, task.projectId),
          eq(agentRuns.agentId, claimed.run.agentId),
          eq(agentRuns.status, "succeeded"),
          isNotNull(agentRuns.sessionId),
        ),
      )
      .orderBy(desc(agentRuns.finishedAt))
      .limit(1);

    return {
      task,
      job: {
        run: toRun(claimed.run),
        task,
        project,
        agentId: claimed.run.agentId,
        previousSessionId: previous?.sessionId ?? null,
      },
    };
  }

  /**
   * Un runner traite une tâche à la fois : s'il en redemande une alors qu'une exécution est encore
   * ouverte, c'est qu'il a redémarré en cours de route. On la clôt et la tâche repart « à faire ».
   */
  private async recoverOrphanedRuns(runnerId: string): Promise<void> {
    const orphans = await this.db
      .select({ id: agentRuns.id })
      .from(agentRuns)
      .where(and(eq(agentRuns.runnerId, runnerId), eq(agentRuns.status, "running")));
    for (const { id } of orphans) {
      await this.finishRun(id, runnerId, {
        outcome: "interrupted",
        error: "Runner redémarré pendant l'exécution",
      });
    }
  }

  private async getOwnRunningRun(runId: string, runnerId: string): Promise<RunRow> {
    const [run] = await this.db.select().from(agentRuns).where(eq(agentRuns.id, runId));
    if (!run || run.runnerId !== runnerId)
      throw new NotFoundError(`Exécution introuvable : ${runId}`);
    if (run.status !== "running") throw new ConflictError("Cette exécution est déjà terminée");
    return run;
  }

  /** Publie un message au nom de l'agent de l'exécution : l'identité vient du serveur, pas du runner. */
  async postRunMessage(runId: string, runnerId: string, input: unknown): Promise<ChatMessage> {
    const run = await this.getOwnRunningRun(runId, runnerId);
    const { content, channel } = RunMessageInputSchema.parse(input);
    const agent = DEFAULT_TEAM.find((a) => a.id === run.agentId);
    if (!agent) throw new ValidationError(`Agent inconnu : ${run.agentId}`);
    return this.store.postMessage(run.projectId, {
      channel,
      content,
      taskId: run.taskId,
      from: { kind: "agent", id: agent.id, role: agent.role },
    });
  }

  /**
   * Clôt une exécution et fait avancer la tâche :
   * - réussite → « en revue » ;
   * - limite de quota atteinte ou runner interrompu → retour « à faire », même agent, reprise plus tard ;
   * - échec → retour « à faire » sans assignation, pour qu'un humain ou Kairo décide.
   */
  async finishRun(
    runId: string,
    runnerId: string,
    input: unknown,
  ): Promise<{ run: AgentRun; task: Task }> {
    await this.getOwnRunningRun(runId, runnerId);
    const data = FinishRunInputSchema.parse(input);
    const [row] = await this.db
      .update(agentRuns)
      .set({
        status: data.outcome,
        summary: data.summary ?? null,
        error: data.error ?? null,
        sessionId: data.sessionId ?? null,
        costUsd: data.costUsd ?? null,
        numTurns: data.numTurns ?? null,
        finishedAt: new Date(),
      })
      .where(eq(agentRuns.id, runId))
      .returning();
    const run = toRun(row!);

    const task =
      data.outcome === "succeeded"
        ? await this.store.updateTask(run.taskId, { status: "in-review" })
        : data.outcome === "rate_limited" || data.outcome === "interrupted"
          ? await this.store.updateTask(run.taskId, { status: "todo" })
          : await this.store.updateTask(run.taskId, { status: "todo", assignee: null });
    return { run, task };
  }
}
