import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { AgentRun, Job, Project, Task } from "@agent-forge/shared";
import { openDatabase } from "./db/client.js";
import { EventBus } from "./events.js";
import { buildServer } from "./server.js";

let app: FastifyInstance;
let bus: EventBus;

beforeEach(async () => {
  bus = new EventBus();
  app = await buildServer({ database: await openDatabase("memory://"), bus });
});

afterEach(async () => {
  await app.close();
});

async function pairRunner(name = "Portable de Mo") {
  const res = await app.inject({ method: "POST", url: "/runners", payload: { name } });
  expect(res.statusCode).toBe(201);
  return res.json() as { runner: { id: string }; token: string };
}

async function setup() {
  const project: Project = (
    await app.inject({ method: "POST", url: "/projects", payload: { name: "Boutique" } })
  ).json();
  const task: Task = (
    await app.inject({
      method: "POST",
      url: `/projects/${project.id}/tasks`,
      payload: { title: "API panier", status: "todo", assignee: { kind: "agent", id: "byte" } },
    })
  ).json();
  const { token } = await pairRunner();
  const as = (method: "POST", url: string, payload?: object) =>
    app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });
  return { project, task, token, as };
}

const claim = (as: Awaited<ReturnType<typeof setup>>["as"]) => as("POST", "/runner/jobs/claim");

async function claimAsNewRunner() {
  const { token } = await pairRunner("Second runner");
  return app.inject({
    method: "POST",
    url: "/runner/jobs/claim",
    headers: { authorization: `Bearer ${token}` },
  });
}

describe("appairage", () => {
  it("donne un jeton une seule fois et ne l'expose jamais ensuite", async () => {
    const { token, runner } = await pairRunner();
    expect(token).toMatch(/^afr_/);
    const list = await app.inject({ method: "GET", url: "/runners" });
    expect(list.json()).toEqual([expect.objectContaining({ id: runner.id, lastSeenAt: null })]);
    expect(JSON.stringify(list.json())).not.toContain(token);
  });

  it("refuse l'API runner sans jeton valide", async () => {
    const none = await app.inject({ method: "POST", url: "/runner/jobs/claim" });
    expect(none.statusCode).toBe(401);
    const bad = await app.inject({
      method: "POST",
      url: "/runner/jobs/claim",
      headers: { authorization: "Bearer afr_faux" },
    });
    expect(bad.statusCode).toBe(401);
  });
});

describe("attribution des tâches", () => {
  it("confie une tâche à faire assignée à un agent, à un seul runner", async () => {
    const { task, project, as } = await setup();
    const res = await claim(as);
    expect(res.statusCode).toBe(200);
    const job: Job = res.json();
    expect(job).toMatchObject({
      agentId: "byte",
      previousSessionId: null,
      project: { id: project.id },
    });
    expect(job.task).toMatchObject({ id: task.id, status: "in-progress" });
    expect(job.run.status).toBe("running");

    expect((await claimAsNewRunner()).statusCode).toBe(204);
  });

  it("ignore les tâches du backlog et celles assignées à un humain", async () => {
    const { project, as } = await setup();
    await claim(as);
    for (const payload of [
      { title: "Idée", assignee: { kind: "agent", id: "atlas" } },
      { title: "Pour Sarah", status: "todo", assignee: { kind: "human", id: "sarah" } },
    ]) {
      await app.inject({ method: "POST", url: `/projects/${project.id}/tasks`, payload });
    }
    expect((await claimAsNewRunner()).statusCode).toBe(204);
  });
});

describe("compte rendu d'exécution", () => {
  it("publie au nom de l'agent, passe la tâche en revue et transmet la session à la suite", async () => {
    const { project, as } = await setup();
    const events: string[] = [];
    bus.subscribe(project.id, (e) => events.push(e.type));
    const job: Job = (await claim(as)).json();

    const msg = await as("POST", `/runner/runs/${job.run.id}/messages`, { content: "J'attaque" });
    expect(msg.statusCode).toBe(201);
    expect(msg.json()).toMatchObject({
      from: { kind: "agent", id: "byte", role: "backend-dev" },
      taskId: job.task.id,
    });

    const done = await as("POST", `/runner/runs/${job.run.id}/finish`, {
      outcome: "succeeded",
      summary: "Endpoints du panier créés",
      sessionId: "session-123",
      costUsd: 0.42,
      numTurns: 7,
    });
    const run: AgentRun = done.json();
    expect(run).toMatchObject({ status: "succeeded", sessionId: "session-123", numTurns: 7 });

    const task: Task = (await app.inject({ method: "GET", url: `/projects/${project.id}/tasks` }))
      .json()
      .at(0);
    expect(task.status).toBe("in-review");
    expect(events).toEqual([
      "task.updated",
      "run.started",
      "message.created",
      "run.finished",
      "task.updated",
    ]);

    // Une nouvelle tâche du même agent reprend sa session Claude.
    await app.inject({
      method: "POST",
      url: `/projects/${project.id}/tasks`,
      payload: { title: "Tests panier", status: "todo", assignee: { kind: "agent", id: "byte" } },
    });
    const next: Job = (await claim(as)).json();
    expect(next.previousSessionId).toBe("session-123");
  });

  it("remet la tâche à faire, sans assignation, après un échec", async () => {
    const { as, project } = await setup();
    const job: Job = (await claim(as)).json();
    await as("POST", `/runner/runs/${job.run.id}/finish`, { outcome: "failed", error: "boum" });
    const [task]: Task[] = (
      await app.inject({ method: "GET", url: `/projects/${project.id}/tasks` })
    ).json();
    expect(task).toMatchObject({ status: "todo", assignee: null });
  });

  it("garde l'agent après une limite de quota, et refuse de clôturer deux fois", async () => {
    const { as, project } = await setup();
    const job: Job = (await claim(as)).json();
    const url = `/runner/runs/${job.run.id}/finish`;
    expect((await as("POST", url, { outcome: "rate_limited" })).statusCode).toBe(200);
    expect((await as("POST", url, { outcome: "succeeded" })).statusCode).toBe(409);
    const [task]: Task[] = (
      await app.inject({ method: "GET", url: `/projects/${project.id}/tasks` })
    ).json();
    expect(task).toMatchObject({ status: "todo", assignee: { kind: "agent", id: "byte" } });
  });

  it("clôt l'exécution orpheline d'un runner qui a redémarré, puis lui redonne la tâche", async () => {
    const { as } = await setup();
    const first: Job = (await claim(as)).json();
    const again: Job = (await claim(as)).json();
    expect(again.task.id).toBe(first.task.id);
    expect(again.run.id).not.toBe(first.run.id);
  });

  it("interdit à un runner de toucher à l'exécution d'un autre", async () => {
    const { as } = await setup();
    const job: Job = (await claim(as)).json();
    const other = await pairRunner("Autre");
    const res = await app.inject({
      method: "POST",
      url: `/runner/runs/${job.run.id}/messages`,
      payload: { content: "intrus" },
      headers: { authorization: `Bearer ${other.token}` },
    });
    expect(res.statusCode).toBe(404);
  });
});
