#!/usr/bin/env node
import { ClaudeExecutor } from "./claude-executor.js";
import { OrchestratorClient } from "./client.js";
import { ConfigError, loadConfig } from "./config.js";
import { DryRunExecutor } from "./executor.js";
import { Worker } from "./worker.js";

/**
 * Runner local : tourne sur la machine de l'utilisateur, récupère les tâches assignées aux agents
 * et les fait réaliser par Claude, avec la clé API de l'utilisateur.
 */
async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }

  const executor =
    config.executor === "dry-run"
      ? new DryRunExecutor()
      : new ClaudeExecutor({
          model: config.model,
          effort: config.effort,
          maxTurns: config.maxTurns,
        });
  const worker = new Worker(
    new OrchestratorClient(config.orchestratorUrl, config.token),
    executor,
    {
      workspaceDir: config.workspaceDir,
      pollIntervalMs: config.pollIntervalMs,
    },
  );

  const controller = new AbortController();
  for (const sig of ["SIGINT", "SIGTERM"] as const) {
    process.once(sig, () => {
      console.log("Arrêt demandé : l'exécution en cours est interrompue et signalée.");
      controller.abort();
    });
  }

  console.log(
    `Runner connecté à ${config.orchestratorUrl} (exécuteur : ${config.executor}, espace de travail : ${config.workspaceDir})`,
  );
  await worker.start(controller.signal);
}

void main();
