import { DEFAULT_TEAM } from "@agent-forge/shared";

export default function Home() {
  return (
    <main>
      <h1>AgentForge</h1>
      <p>Votre équipe d&apos;agents</p>
      <ul className="team">
        {DEFAULT_TEAM.map((agent) => (
          <li key={agent.id}>
            <strong>{agent.name}</strong>
            <span>{agent.title}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
