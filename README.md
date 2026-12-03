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
- `apps/runner` : CLI local qui exécutera les agents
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
