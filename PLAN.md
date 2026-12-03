# AgentForge — Plan de développement

> Application web de supervision : l'utilisateur dirige une équipe d'agents IA (et de développeurs humains)
> qui collaborent sur des projets logiciels, dans un bureau virtuel 3D.

## 1. Vision produit

- **Bureau virtuel 3D** en perspective : chaque agent est un personnage à son poste ; il se déplace pour discuter.
- **Équipe mixte** : agents IA + développeurs humains, qui peuvent discuter avec les agents et leur assigner des tâches.
- **Supervision** : l'utilisateur valide les décisions clés (backlog, merge des PR, budget).
- **Circuit PR complet** : un dev crée la PR → Sentinel la relit → Probe/Lens testent → l'utilisateur valide le merge.

## 2. Les 9 agents et leurs skills

| Agent        | Rôle                 | Skills principaux                                                                                                                 |
| ------------ | -------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **Atlas**    | Product Owner        | Vision produit, user stories (INVEST), critères d'acceptation (Gherkin), priorisation (MoSCoW / WSJF), arbitrage du backlog       |
| **Nova**     | Product Manager      | Analyse marché/concurrence, roadmap, KPI, specs fonctionnelles, recherche web                                                     |
| **Kairo**    | Scrum Master         | Planification de sprint, daily, rétrospective, détection de blocages, modération des discussions (anti-dérive), suivi de vélocité |
| **Byte**     | Dev Backend          | API REST/GraphQL, modélisation BDD, auth, sécurité OWASP Top 10, tests unitaires, Git (branches, commits, PR)                     |
| **Pixel**    | Dev Frontend         | React/TypeScript, composants accessibles (WCAG 2.2), responsive, performance (Core Web Vitals), tests de composants               |
| **Link**     | Intégration / DevOps | Contrats d'API, CI/CD, Docker, résolution de conflits Git, environnements                                                         |
| **Probe**    | Testeur API          | Tests d'intégration et de contrat, cas limites, tests de charge légers, rapports de bugs                                          |
| **Lens**     | Testeur Frontend     | Tests E2E (Playwright), régression visuelle, audit accessibilité, parcours utilisateur                                            |
| **Sentinel** | Revue de PR          | Revue de code, sécurité, lisibilité, couverture de tests, conformité aux conventions, verdict approve / request changes           |

Les skills sont des fichiers de configuration par rôle (`packages/shared/skills/<role>.md`) chargés dans le prompt système et les outils autorisés de chaque agent.

## 3. Modèle d'exécution et compliance Anthropic

Vérification faite dans la documentation Anthropic (Legal & Compliance, Agent SDK) :

- ❌ L'app **ne doit pas** proposer « Se connecter avec Claude.ai » ni stocker les identifiants/abonnements des utilisateurs.
- ❌ **Correction (étape 3)** : la documentation de l'Agent SDK précise que, sauf accord préalable d'Anthropic,
  un produit tiers bâti dessus ne peut pas utiliser la connexion claude.ai ni les limites d'un abonnement
  (https://code.claude.com/docs/en/agent-sdk/overview). Le runner ne peut donc **pas** utiliser l'abonnement
  Claude de l'utilisateur, même sur sa propre machine.
- ✅ **Runner local** : un CLI (`apps/runner`) tourne sur la machine de l'utilisateur, exécute les agents avec
  l'Agent SDK et la **clé API Anthropic de l'utilisateur** (ou Bedrock / Vertex AI / Foundry). Il refuse de
  démarrer sans ces identifiants. La clé reste sur la machine de l'utilisateur : l'orchestrateur ne la voit jamais.
- ✅ **Mode clé API hébergé** (plus tard) : l'utilisateur confie sa clé (chiffrée) pour une exécution côté serveur.
- **Une session par agent** : contexte isolé, prompts courts, cache de prompt → économie de tokens.
- **Gestion des limites** : détection des quotas atteints, mise en pause automatique, reprise planifiée.

## 4. Architecture technique

```
[Web UI (Next.js + Three.js)] ⇄ WebSocket ⇄ [Orchestrateur (Node/TS)] ⇄ bus de messages (Redis) ⇄ [Runner(s) agents]
                                                    │
                                              PostgreSQL (projets, tâches, messages, PR)
                                                    │
                                               GitHub API (branches, PR, reviews)
```

- **Orchestrateur** : machine à états des tâches, routage des messages entre agents, règles anti-dérive (budget de tours par discussion, résumé forcé par Kairo).
- **Runner** : Claude Agent SDK, un worktree Git par agent pour éviter les conflits.
- **UI** : React Three Fiber pour le bureau 3D, canaux de discussion, Kanban, fiche agent, écran limites & reprise.

## 5. Structure du monorepo

```
apps/web            # Interface Next.js + bureau 3D
apps/orchestrator   # API, WebSocket, machine à états
apps/runner         # CLI local qui exécute les agents
packages/shared     # Types, schémas de messages, définitions des rôles et skills
docs/               # Designs, décisions d'architecture
```

## 6. Feuille de route

1. **Socle** : monorepo (pnpm + Turborepo), lint, CI, types partagés.
2. **Orchestrateur minimal** : projets, tâches, messages, WebSocket.
3. **Runner local** : connexion sécurisée, exécution d'un agent via Agent SDK.
4. **Premier duo** : Atlas + Byte produisent une story et son code.
5. **Équipe complète** : les 9 agents, skills chargés depuis `packages/shared`.
6. **Circuit PR** : intégration GitHub, revue Sentinel, tests Probe/Lens, merge validé par l'utilisateur.
7. **UI 2D fonctionnelle** : discussions, Kanban, fiche agent.
8. **Bureau virtuel 3D** : personnages, postes, animations de déplacement.
9. **Humains dans l'équipe** : invitations, chat avec les agents, assignation de tâches.
10. **Limites & reprise, mode clé API, bêta publique.**

## 7. Risques identifiés

- Dérive des discussions entre agents → budget de tours, modération par Kairo.
- Qualité du code → revue Sentinel obligatoire, tests automatiques, validation humaine.
- Conflits Git → un worktree par agent, Link gère les merges.
- Coûts / quotas → sessions isolées, cache, pause automatique.
- Juridique → respect strict des conditions d'Anthropic (voir §3).

## 8. Sources

- Documentation Anthropic : Claude Agent SDK, Legal & Compliance
- OWASP Top 10 / ASVS
- WCAG 2.2, Core Web Vitals
