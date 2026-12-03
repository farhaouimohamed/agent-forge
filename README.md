# AgentForge

Supervisez une équipe d'agents IA (et de développeurs humains) qui conçoivent, codent, testent et relisent vos projets logiciels.

Voir [PLAN.md](./PLAN.md) pour la vision, l'architecture et la feuille de route.

## Démarrage

Prérequis : Node.js 22+ et pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm dev          # lance l'orchestrateur (port 4000) et l'interface web (port 3000)
```

| Commande         | Rôle                       |
| ---------------- | -------------------------- |
| `pnpm build`     | Compile tous les paquets   |
| `pnpm test`      | Lance les tests (Vitest)   |
| `pnpm lint`      | ESLint                     |
| `pnpm typecheck` | Vérification TypeScript    |
| `pnpm format`    | Formate le code (Prettier) |

## Structure

- `apps/web` : interface Next.js
- `apps/orchestrator` : API Fastify et temps réel (voir ci-dessous)
- `apps/runner` : CLI local qui fait travailler les agents avec Claude (voir ci-dessous)
- `packages/shared` : définitions des agents, schémas de messages (Zod)

## Orchestrateur

Base de données : sans configuration, l'orchestrateur utilise **PGlite** (PostgreSQL embarqué) stocké dans
`apps/orchestrator/.data/`. Pour un vrai PostgreSQL :

```bash
docker compose up -d
DATABASE_URL=postgres://forge:forge@localhost:5432/agentforge pnpm dev
```

Les migrations sont appliquées au démarrage. Après une modification de `src/db/schema.ts` :
`pnpm --filter @agent-forge/orchestrator db:generate`.

| Méthode        | Route                    | Rôle                                                                |
| -------------- | ------------------------ | ------------------------------------------------------------------- |
| `GET`          | `/health`                | État du serveur                                                     |
| `GET`          | `/agents`                | Les 9 agents de l'équipe                                            |
| `GET` / `POST` | `/projects`              | Lister / créer un projet                                            |
| `GET`          | `/projects/:id`          | Lire un projet                                                      |
| `GET` / `POST` | `/projects/:id/tasks`    | Lister / créer une tâche                                            |
| `PATCH`        | `/tasks/:id`             | Modifier une tâche (statut, assignation…)                           |
| `GET` / `POST` | `/projects/:id/messages` | Lire (`?channel=&limit=&before=`) / publier un message              |
| `WS`           | `/projects/:id/live`     | Flux temps réel : `task.created`, `task.updated`, `message.created` |

## Runner

Le runner tourne sur votre machine. Il prend les tâches « à faire » assignées à un agent, les fait réaliser
par Claude (Agent SDK) dans `~/.agent-forge/workspaces/<projet>`, publie les messages de l'agent dans la
discussion du projet, puis passe la tâche « en revue ». Chaque agent garde sa propre session Claude par projet.

Il utilise **votre clé API Anthropic** : sans accord d'Anthropic, un produit bâti sur l'Agent SDK ne peut pas
utiliser un abonnement claude.ai.

```bash
# 1. Appairer le runner (une fois) et noter le jeton renvoyé
curl -X POST localhost:4000/runners -H 'content-type: application/json' -d '{"name":"Mon portable"}'

# 2. Lancer le runner
export AGENT_FORGE_TOKEN=afr_...
export ANTHROPIC_API_KEY=sk-ant-...
pnpm --filter @agent-forge/runner build && node apps/runner/dist/main.js
```

| Variable                | Défaut                      | Rôle                                                                    |
| ----------------------- | --------------------------- | ----------------------------------------------------------------------- |
| `AGENT_FORGE_URL`       | `http://localhost:4000`     | Adresse de l'orchestrateur                                              |
| `AGENT_FORGE_TOKEN`     | —                           | Jeton obtenu à l'appairage (obligatoire)                                |
| `ANTHROPIC_API_KEY`     | —                           | Votre clé API ; ou `CLAUDE_CODE_USE_BEDROCK` / `_VERTEX` / `_FOUNDRY=1` |
| `AGENT_FORGE_EXECUTOR`  | `claude`                    | `dry-run` pour tester l'installation sans appeler Claude                |
| `AGENT_FORGE_MODEL`     | `claude-opus-5-5`           | Modèle Claude                                                           |
| `AGENT_FORGE_EFFORT`    | `high`                      | `low`, `medium`, `high`, `xhigh` ou `max`                               |
| `AGENT_FORGE_MAX_TURNS` | `50`                        | Nombre maximal de tours par tâche                                       |
| `AGENT_FORGE_WORKSPACE` | `~/.agent-forge/workspaces` | Dossier des espaces de travail                                          |
| `AGENT_FORGE_POLL_MS`   | `5000`                      | Intervalle entre deux demandes de tâche                                 |

Chaque rôle n'a que les outils de son métier : les développeurs et testeurs lisent, écrivent et lancent des
commandes ; Sentinel (revue de PR) ne peut pas modifier le code ; le PO et le PM peuvent chercher sur le web.
Les agents n'ont **pas** encore de bac à sable : ils exécutent leurs commandes avec vos droits, dans le dossier
du projet. À n'utiliser que sur des projets de test pour l'instant.
