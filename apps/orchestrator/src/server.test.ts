import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import WebSocket from "ws";
import type { Project, Task } from "@agent-forge/shared";
import { openDatabase } from "./db/client.js";
import { buildServer } from "./server.js";

let app: FastifyInstance;

beforeEach(async () => {
  app = await buildServer({ database: await openDatabase("memory://") });
});

afterEach(async () => {
  await app.close();
});

async function createProject(name = "Boutique en ligne"): Promise<Project> {
  const res = await app.inject({ method: "POST", url: "/projects", payload: { name } });
  expect(res.statusCode).toBe(201);
  return res.json();
}

async function createTask(projectId: string, payload: object = { title: "API panier" }) {
  return app.inject({ method: "POST", url: `/projects/${projectId}/tasks`, payload });
}

const byte = { kind: "agent", id: "byte", role: "backend-dev" } as const;

describe("santé et équipe", () => {
  it("répond sur /health", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.json()).toEqual({ status: "ok" });
  });

  it("liste les 9 agents", async () => {
    const res = await app.inject({ method: "GET", url: "/agents" });
    expect(res.json()).toHaveLength(9);
  });
});

describe("projets", () => {
  it("crée, liste et lit un projet", async () => {
    const project = await createProject();
    expect(project).toMatchObject({ name: "Boutique en ligne", description: "" });

    const list = await app.inject({ method: "GET", url: "/projects" });
    expect(list.json()).toEqual([project]);

    const one = await app.inject({ method: "GET", url: `/projects/${project.id}` });
    expect(one.json()).toEqual(project);
  });

  it("refuse un nom vide", async () => {
    const res = await app.inject({ method: "POST", url: "/projects", payload: { name: "  " } });
    expect(res.statusCode).toBe(400);
  });

  it("renvoie 404 pour un projet inconnu ou un identifiant mal formé", async () => {
    const unknown = "00000000-0000-4000-8000-000000000000";
    expect((await app.inject({ method: "GET", url: `/projects/${unknown}` })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: "/projects/abc" })).statusCode).toBe(404);
  });
});

describe("tâches", () => {
  it("crée une tâche dans le backlog puis la fait avancer", async () => {
    const project = await createProject();
    const created = await createTask(project.id);
    expect(created.statusCode).toBe(201);
    const task: Task = created.json();
    expect(task).toMatchObject({ status: "backlog", assignee: null, projectId: project.id });

    const updated = await app.inject({
      method: "PATCH",
      url: `/tasks/${task.id}`,
      payload: { status: "in-progress", assignee: { kind: "agent", id: "byte" } },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({
      status: "in-progress",
      assignee: { kind: "agent", id: "byte" },
    });

    const list = await app.inject({ method: "GET", url: `/projects/${project.id}/tasks` });
    expect(list.json()).toHaveLength(1);
  });

  it("refuse un statut inconnu, une mise à jour vide et un agent inexistant", async () => {
    const project = await createProject();
    const task: Task = (await createTask(project.id)).json();
    const patch = (payload: object) =>
      app.inject({ method: "PATCH", url: `/tasks/${task.id}`, payload });

    expect((await patch({ status: "fini" })).statusCode).toBe(400);
    expect((await patch({})).statusCode).toBe(400);
    expect((await patch({ assignee: { kind: "agent", id: "inconnu" } })).statusCode).toBe(400);
  });
});

describe("messages", () => {
  it("publie et relit les messages par canal, dans l'ordre", async () => {
    const project = await createProject();
    const url = `/projects/${project.id}/messages`;
    for (const content of ["un", "deux", "trois"]) {
      const res = await app.inject({ method: "POST", url, payload: { from: byte, content } });
      expect(res.statusCode).toBe(201);
    }
    await app.inject({
      method: "POST",
      url,
      payload: { channel: "backend", from: { kind: "supervisor", id: "moi" }, content: "go" },
    });

    const general = await app.inject({ method: "GET", url: `${url}?channel=general` });
    expect(general.json().map((m: { content: string }) => m.content)).toEqual([
      "un",
      "deux",
      "trois",
    ]);

    const lastTwo = await app.inject({ method: "GET", url: `${url}?channel=general&limit=2` });
    expect(lastTwo.json().map((m: { content: string }) => m.content)).toEqual(["deux", "trois"]);
  });

  it("refuse un agent qui usurpe un autre rôle", async () => {
    const project = await createProject();
    const res = await app.inject({
      method: "POST",
      url: `/projects/${project.id}/messages`,
      payload: { from: { kind: "agent", id: "byte", role: "pr-reviewer" }, content: "LGTM" },
    });
    expect(res.statusCode).toBe(400);
  });

  it("refuse de citer une tâche d'un autre projet", async () => {
    const a = await createProject("A");
    const b = await createProject("B");
    const taskOfB: Task = (await createTask(b.id)).json();
    const res = await app.inject({
      method: "POST",
      url: `/projects/${a.id}/messages`,
      payload: { from: byte, content: "je prends", taskId: taskOfB.id },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("temps réel", () => {
  it("diffuse les événements du projet aux clients WebSocket, et seulement eux", async () => {
    const project = await createProject();
    const other = await createProject("Autre");
    await app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = app.server.address() as { port: number };

    const ws = new WebSocket(`ws://127.0.0.1:${port}/projects/${project.id}/live`);
    const received: { type: string }[] = [];
    await new Promise<void>((resolve, reject) => {
      ws.on("message", (data) => {
        const event = JSON.parse(String(data));
        if (event.type === "ready") resolve();
        else received.push(event);
      });
      ws.on("error", reject);
    });

    await createTask(other.id, { title: "ne doit pas arriver" });
    const task: Task = (await createTask(project.id)).json();
    await app.inject({ method: "PATCH", url: `/tasks/${task.id}`, payload: { status: "todo" } });
    await app.inject({
      method: "POST",
      url: `/projects/${project.id}/messages`,
      payload: { from: byte, content: "C'est parti" },
    });

    await expect.poll(() => received.length).toBe(3);
    expect(received.map((e) => e.type)).toEqual([
      "task.created",
      "task.updated",
      "message.created",
    ]);
    ws.close();
  });

  it("ferme la connexion pour un projet inconnu", async () => {
    await app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = app.server.address() as { port: number };
    const ws = new WebSocket(
      `ws://127.0.0.1:${port}/projects/00000000-0000-4000-8000-000000000000/live`,
    );
    const code = await new Promise<number>((resolve) => ws.on("close", resolve));
    expect(code).toBe(4404);
  });
});
