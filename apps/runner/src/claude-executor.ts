import { query, type Options, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { TOOLS_BY_ROLE, type Job } from "@agent-forge/shared";
import type { AgentExecutor, ExecutionContext, ExecutionResult } from "./executor.js";
import { buildSystemPromptAppend, buildTaskPrompt, findAgent } from "./prompt.js";

export interface ClaudeExecutorOptions {
  model: string;
  effort: NonNullable<Options["effort"]>;
  maxTurns: number;
}

const DEFAULT_RATE_LIMIT_PAUSE_MS = 15 * 60_000;

/** Un horodatage en secondes ou en millisecondes devient une date. */
function toDate(epoch: number): Date {
  return new Date(epoch < 1e12 ? epoch * 1000 : epoch);
}

/**
 * Fait travailler un agent avec le Claude Agent SDK, dans une session qui lui est propre.
 * Chaque agent reprend sa dernière session sur le projet, ce qui évite de relire tout le contexte.
 */
export class ClaudeExecutor implements AgentExecutor {
  constructor(private readonly options: ClaudeExecutorOptions) {}

  async run(job: Job, ctx: ExecutionContext): Promise<ExecutionResult> {
    try {
      return await this.runOnce(job, ctx, job.previousSessionId ?? undefined);
    } catch (err) {
      if (ctx.signal.aborted) return { outcome: "interrupted" };
      // Une session introuvable (dossier déplacé, autre machine) ne doit pas bloquer la tâche.
      if (job.previousSessionId) return this.runOnce(job, ctx, undefined);
      throw err;
    }
  }

  private async runOnce(
    job: Job,
    ctx: ExecutionContext,
    resume: string | undefined,
  ): Promise<ExecutionResult> {
    const agent = findAgent(job.agentId);
    const tools = [...TOOLS_BY_ROLE[agent.role]];
    const abortController = new AbortController();
    const onAbort = () => abortController.abort();
    ctx.signal.addEventListener("abort", onAbort, { once: true });

    const options: Options = {
      cwd: ctx.cwd,
      model: this.options.model,
      effort: this.options.effort,
      maxTurns: this.options.maxTurns,
      resume,
      abortController,
      // Seuls les outils du rôle existent pour l'agent, et ils s'exécutent sans demande.
      tools,
      allowedTools: tools,
      permissionMode: "dontAsk",
      // Les réglages personnels de l'utilisateur (~/.claude) ne s'appliquent pas aux agents.
      settingSources: ["project"],
      systemPrompt: {
        type: "preset",
        preset: "claude_code",
        append: buildSystemPromptAppend(agent),
      },
      env: { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: "agent-forge-runner/0.1.0" },
    };

    let sessionId: string | undefined;
    let retryAt: Date | undefined;
    let rateLimited = false;

    try {
      for await (const message of query({ prompt: buildTaskPrompt(job), options })) {
        sessionId = message.session_id ?? sessionId;
        const limit = rateLimitOf(message);
        if (limit) {
          rateLimited = true;
          retryAt = limit.retryAt ?? retryAt;
        }
        if (message.type === "assistant" && message.parent_tool_use_id === null) {
          for (const block of message.message.content) {
            if (block.type === "text" && block.text.trim()) ctx.onText(block.text.trim());
          }
        }
        if (message.type === "result") {
          const base = {
            sessionId,
            costUsd: message.total_cost_usd,
            numTurns: message.num_turns,
          };
          if (rateLimited) {
            return {
              ...base,
              outcome: "rate_limited",
              error: "Limite de quota de l'API Claude atteinte",
              retryAt: retryAt ?? new Date(Date.now() + DEFAULT_RATE_LIMIT_PAUSE_MS),
            };
          }
          if (message.subtype === "success" && !message.is_error) {
            return { ...base, outcome: "succeeded", summary: message.result };
          }
          const errors = message.subtype === "success" ? [message.result] : message.errors;
          return {
            ...base,
            outcome: "failed",
            error: `${message.subtype} : ${errors.join(" ; ")}`.slice(0, 5_000),
          };
        }
      }
    } finally {
      ctx.signal.removeEventListener("abort", onAbort);
    }

    if (ctx.signal.aborted) return { outcome: "interrupted", sessionId };
    return { outcome: "failed", sessionId, error: "La session s'est terminée sans résultat" };
  }
}

function rateLimitOf(message: SDKMessage): { retryAt?: Date } | null {
  if (message.type === "rate_limit_event" && message.rate_limit_info.status === "rejected") {
    const resetsAt = message.rate_limit_info.resetsAt;
    return { retryAt: resetsAt ? toDate(resetsAt) : undefined };
  }
  if (message.type === "assistant" && message.error === "rate_limit") return {};
  return null;
}
