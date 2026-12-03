export interface RunnerConfig {
  orchestratorUrl: string;
}

/** Lit la configuration du runner local depuis l'environnement. */
export function loadConfig(env: Record<string, string | undefined> = process.env): RunnerConfig {
  const orchestratorUrl = env.AGENT_FORGE_URL ?? "http://localhost:4000";
  try {
    new URL(orchestratorUrl);
  } catch {
    throw new Error(`AGENT_FORGE_URL invalide : ${orchestratorUrl}`);
  }
  return { orchestratorUrl };
}
