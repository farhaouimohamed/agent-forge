import type { FastifyInstance } from "fastify";
import type { EventBus } from "../events.js";
import type { Store } from "../store.js";

interface Deps {
  store: Store;
  bus: EventBus;
}

export async function apiRoutes(app: FastifyInstance, { store, bus }: Deps) {
  app.get("/projects", () => store.listProjects());

  app.post("/projects", async (req, reply) => {
    reply.code(201);
    return store.createProject(req.body);
  });

  app.get<{ Params: { id: string } }>("/projects/:id", (req) => store.getProject(req.params.id));

  app.get<{ Params: { id: string } }>("/projects/:id/tasks", (req) =>
    store.listTasks(req.params.id),
  );

  app.post<{ Params: { id: string } }>("/projects/:id/tasks", async (req, reply) => {
    const task = await store.createTask(req.params.id, req.body);
    bus.publish(task.projectId, { type: "task.created", task });
    reply.code(201);
    return task;
  });

  app.patch<{ Params: { id: string } }>("/tasks/:id", async (req) => {
    const task = await store.updateTask(req.params.id, req.body);
    bus.publish(task.projectId, { type: "task.updated", task });
    return task;
  });

  app.get<{
    Params: { id: string };
    Querystring: { channel?: string; limit?: string; before?: string };
  }>("/projects/:id/messages", (req) =>
    store.listMessages(req.params.id, {
      channel: req.query.channel,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      before: req.query.before,
    }),
  );

  app.post<{ Params: { id: string } }>("/projects/:id/messages", async (req, reply) => {
    const message = await store.postMessage(req.params.id, req.body);
    bus.publish(message.projectId, { type: "message.created", message });
    reply.code(201);
    return message;
  });

  /** Flux temps réel d'un projet : chaque événement est envoyé en JSON. */
  app.get<{ Params: { id: string } }>(
    "/projects/:id/live",
    { websocket: true },
    async (socket, req) => {
      const projectId = req.params.id;
      const exists = await store.getProject(projectId).then(
        () => true,
        () => false,
      );
      if (!exists) {
        socket.close(4404, "Projet introuvable");
        return;
      }
      const unsubscribe = bus.subscribe(projectId, (event) => {
        socket.send(JSON.stringify(event));
      });
      socket.on("close", unsubscribe);
      socket.send(JSON.stringify({ type: "ready", projectId }));
    },
  );
}
