import { homedir } from "node:os";
import { join } from "node:path";

export type ExecutorKind = "claude" | "dry-run";

export interface RunnerConfig {
  orchestratorUrl: string;
  token: string;
  workspaceDir: string;
  pollIntervalMs: number;
  executor: ExecutorKind;
  model: string;
  effort: "low" | "medium" | "high" | "xhigh" | "max";
  maxTurns: number;
}

type Env = Record<string, string | undefined>;

export class ConfigError extends Error {}

const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

/** Lit la configuration du runner depuis l'environnement. */
export function loadConfig(env: Env = process.env): RunnerConfig {
  const orchestratorUrl = env.AGENT_FORGE_URL ?? "http://localhost:4000";
  try {
    new URL(orchestratorUrl);
  } catch {
    throw new ConfigError(`AGENT_FORGE_URL invalide : ${orchestratorUrl}`);
  }

  const token = env.AGENT_FORGE_TOKEN;
  if (!token) {
    throw new ConfigError(
      "AGENT_FORGE_TOKEN manquant : appairez ce runner (POST /runners) et renseignez le jeton obtenu.",
    );
  }

  const executor = (env.AGENT_FORGE_EXECUTOR ?? "claude") as ExecutorKind;
  if (executor !== "claude" && executor !== "dry-run") {
    throw new ConfigError(`AGENT_FORGE_EXECUTOR doit valoir "claude" ou "dry-run"`);
  }
  if (executor === "claude") assertClaudeCredentials(env);

  const effort = (env.AGENT_FORGE_EFFORT ?? "high") as RunnerConfig["effort"];
  if (!EFFORTS.includes(effort)) {
    throw new ConfigError(`AGENT_FORGE_EFFORT doit valoir ${EFFORTS.join(", ")}`);
  }

  return {
    orchestratorUrl,
    token,
    workspaceDir: env.AGENT_FORGE_WORKSPACE ?? join(homedir(), ".agent-forge", "workspaces"),
    pollIntervalMs: positiveInt(env.AGENT_FORGE_POLL_MS, 5_000, "AGENT_FORGE_POLL_MS"),
    executor,
    model: env.AGENT_FORGE_MODEL ?? "claude-opus-5-5",
    effort,
    maxTurns: positiveInt(env.AGENT_FORGE_MAX_TURNS, 50, "AGENT_FORGE_MAX_TURNS"),
  };
}

function positiveInt(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new ConfigError(`${name} doit être un entier positif`);
  return n;
}

/**
 * Les conditions d'Anthropic interdisent à un produit tiers bâti sur l'Agent SDK d'utiliser
 * la connexion claude.ai (abonnement) sans accord préalable : le runner exige donc la clé API
 * de l'utilisateur, ou un fournisseur cloud (Bedrock, Vertex AI, Foundry).
 */
export function assertClaudeCredentials(env: Env): void {
  const cloud = ["CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY"];
  if (env.ANTHROPIC_API_KEY || cloud.some((name) => env[name] === "1")) return;
  throw new ConfigError(
    "Aucune clé API Claude : définissez ANTHROPIC_API_KEY (console.anthropic.com), " +
      "ou CLAUDE_CODE_USE_BEDROCK / CLAUDE_CODE_USE_VERTEX / CLAUDE_CODE_USE_FOUNDRY=1. " +
      "La connexion avec un abonnement claude.ai n'est pas autorisée pour AgentForge.",
  );
}
