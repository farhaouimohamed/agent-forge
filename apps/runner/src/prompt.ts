import { DEFAULT_TEAM, type AgentDefinition, type Job } from "@agent-forge/shared";

export function findAgent(agentId: string): AgentDefinition {
  const agent = DEFAULT_TEAM.find((a) => a.id === agentId);
  if (!agent) throw new Error(`Agent inconnu : ${agentId}`);
  return agent;
}

/** Consignes ajoutées au prompt système de Claude Code pour incarner un agent de l'équipe. */
export function buildSystemPromptAppend(agent: AgentDefinition): string {
  return [
    `Tu es ${agent.name}, ${agent.title} dans une équipe AgentForge composée d'agents IA et de développeurs humains.`,
    `Tes compétences : ${agent.skills.join(", ")}.`,
    "Règles :",
    "- Reste dans ton rôle ; si une demande relève d'un autre membre de l'équipe, dis-le.",
    "- Travaille uniquement dans le répertoire courant, qui est l'espace de travail du projet.",
    "- Écris tes messages en français, de façon concise : ils sont lus par l'équipe et le superviseur.",
    "- Termine par un résumé de ce que tu as fait, de ce qui reste à faire et des points à valider.",
  ].join("\n");
}

/** Message de départ décrivant la tâche à réaliser. */
export function buildTaskPrompt(job: Job): string {
  const { project, task } = job;
  return [
    `Projet : ${project.name}`,
    project.description ? `Description du projet : ${project.description}` : null,
    "",
    `Tâche : ${task.title}`,
    task.description ? `Détails :\n${task.description}` : null,
  ]
    .filter((line) => line !== null)
    .join("\n");
}
