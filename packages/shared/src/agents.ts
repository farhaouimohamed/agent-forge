export const AGENT_ROLES = [
  "product-owner",
  "product-manager",
  "scrum-master",
  "backend-dev",
  "frontend-dev",
  "integration",
  "api-tester",
  "frontend-tester",
  "pr-reviewer",
] as const;

export type AgentRole = (typeof AGENT_ROLES)[number];

export interface AgentDefinition {
  id: string;
  name: string;
  role: AgentRole;
  title: string;
  skills: readonly string[];
}

/** Outils Claude autorisés par rôle : le moindre privilège nécessaire au métier. */
const READ = ["Read", "Glob", "Grep"] as const;
const WRITE = ["Write", "Edit"] as const;
export const TOOLS_BY_ROLE: Record<AgentRole, readonly string[]> = {
  "product-owner": [...READ, "WebSearch", "WebFetch"],
  "product-manager": [...READ, "WebSearch", "WebFetch"],
  "scrum-master": [...READ],
  "backend-dev": [...READ, ...WRITE, "Bash"],
  "frontend-dev": [...READ, ...WRITE, "Bash"],
  integration: [...READ, ...WRITE, "Bash"],
  "api-tester": [...READ, ...WRITE, "Bash"],
  "frontend-tester": [...READ, ...WRITE, "Bash"],
  "pr-reviewer": [...READ, "Bash"],
};

export const DEFAULT_TEAM: readonly AgentDefinition[] = [
  {
    id: "atlas",
    name: "Atlas",
    role: "product-owner",
    title: "Product Owner",
    skills: [
      "vision produit",
      "user stories INVEST",
      "critères d'acceptation Gherkin",
      "priorisation MoSCoW / WSJF",
      "arbitrage du backlog",
    ],
  },
  {
    id: "nova",
    name: "Nova",
    role: "product-manager",
    title: "Product Manager",
    skills: [
      "analyse marché et concurrence",
      "roadmap",
      "KPI",
      "spécifications fonctionnelles",
      "recherche web",
    ],
  },
  {
    id: "kairo",
    name: "Kairo",
    role: "scrum-master",
    title: "Scrum Master",
    skills: [
      "planification de sprint",
      "daily et rétrospective",
      "détection de blocages",
      "modération anti-dérive",
      "suivi de vélocité",
    ],
  },
  {
    id: "byte",
    name: "Byte",
    role: "backend-dev",
    title: "Dev Backend",
    skills: [
      "API REST / GraphQL",
      "modélisation BDD",
      "authentification",
      "sécurité OWASP Top 10",
      "tests unitaires",
      "Git et PR",
    ],
  },
  {
    id: "pixel",
    name: "Pixel",
    role: "frontend-dev",
    title: "Dev Frontend",
    skills: [
      "React / TypeScript",
      "accessibilité WCAG 2.2",
      "responsive",
      "Core Web Vitals",
      "tests de composants",
    ],
  },
  {
    id: "link",
    name: "Link",
    role: "integration",
    title: "Intégration / DevOps",
    skills: ["contrats d'API", "CI/CD", "Docker", "résolution de conflits Git", "environnements"],
  },
  {
    id: "probe",
    name: "Probe",
    role: "api-tester",
    title: "Testeur API",
    skills: [
      "tests d'intégration et de contrat",
      "cas limites",
      "tests de charge légers",
      "rapports de bugs",
    ],
  },
  {
    id: "lens",
    name: "Lens",
    role: "frontend-tester",
    title: "Testeur Frontend",
    skills: [
      "tests E2E Playwright",
      "régression visuelle",
      "audit accessibilité",
      "parcours utilisateur",
    ],
  },
  {
    id: "sentinel",
    name: "Sentinel",
    role: "pr-reviewer",
    title: "Revue de PR",
    skills: [
      "revue de code",
      "sécurité",
      "lisibilité",
      "couverture de tests",
      "conventions",
      "verdict approve / request changes",
    ],
  },
];
