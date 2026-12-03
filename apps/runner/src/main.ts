#!/usr/bin/env node
import { loadConfig } from "./config.js";

/**
 * Runner local : tourne sur la machine de l'utilisateur et exécutera les agents
 * avec son propre Claude Code / Agent SDK (étape 3 de la feuille de route).
 */
async function main() {
  const { orchestratorUrl } = loadConfig();
  const res = await fetch(new URL("/health", orchestratorUrl)).catch(() => null);
  if (!res?.ok) {
    console.error(`Orchestrateur injoignable sur ${orchestratorUrl}`);
    process.exit(1);
  }
  console.log(`Connecté à l'orchestrateur ${orchestratorUrl}`);
}

void main();
