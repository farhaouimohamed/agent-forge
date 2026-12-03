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
- `apps/orchestrator` : API Fastify (`/health`, `/agents`)
- `apps/runner` : CLI local qui exécutera les agents
- `packages/shared` : définitions des agents, schémas de messages (Zod)
