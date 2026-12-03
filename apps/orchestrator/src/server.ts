import Fastify from "fastify";
import websocket from "@fastify/websocket";
import { ZodError } from "zod";
import { DEFAULT_TEAM } from "@agent-forge/shared";
import type { Database } from "./db/client.js";
import { EventBus } from "./events.js";
import { apiRoutes } from "./routes/api.js";
import { runnerAdminRoutes, runnerApiRoutes } from "./routes/runner.js";
import { ConflictError, RunnerService, UnauthorizedError } from "./runners.js";
import { NotFoundError, Store, ValidationError } from "./store.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ServerOptions {
  database: Database;
  bus?: EventBus;
  logger?: boolean;
}

export async function buildServer({
  database,
  bus = new EventBus(),
  logger = false,
}: ServerOptions) {
  const app = Fastify({ logger });
  const store = new Store(database.db);
  const runners = new RunnerService(database.db, store);

  await app.register(websocket);

  // Un identifiant mal formé ne peut désigner aucune ressource : 404 plutôt qu'une erreur SQL.
  app.addHook("preValidation", async (req) => {
    const id = (req.params as { id?: string } | undefined)?.id;
    if (id !== undefined && !UUID_RE.test(id)) throw new NotFoundError(`Introuvable : ${id}`);
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: "Requête invalide", issues: err.issues });
    }
    if (err instanceof ValidationError) return reply.code(400).send({ error: err.message });
    if (err instanceof NotFoundError) return reply.code(404).send({ error: err.message });
    if (err instanceof UnauthorizedError) return reply.code(401).send({ error: err.message });
    if (err instanceof ConflictError) return reply.code(409).send({ error: err.message });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: (err as Error).message });
    app.log.error(err);
    return reply.code(500).send({ error: "Erreur interne" });
  });

  app.get("/health", async () => ({ status: "ok" }));
  app.get("/agents", async () => DEFAULT_TEAM);

  await app.register(apiRoutes, { store, bus });
  await app.register(runnerAdminRoutes, { runners, bus });
  await app.register(runnerApiRoutes, { runners, bus, prefix: "/runner" });

  app.addHook("onClose", () => database.close());

  return app;
}
