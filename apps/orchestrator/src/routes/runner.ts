import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Runner } from "@agent-forge/shared";
import type { EventBus } from "../events.js";
import type { RunnerService } from "../runners.js";

interface Deps {
  runners: RunnerService;
  bus: EventBus;
}

declare module "fastify" {
  interface FastifyRequest {
    runner?: Runner;
  }
}

function bearer(req: FastifyRequest): string | undefined {
  const header = req.headers.authorization;
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : undefined;
}

/** Administration des runners, côté superviseur. */
export async function runnerAdminRoutes(app: FastifyInstance, { runners }: Deps) {
  app.get("/runners", () => runners.listRunners());

  app.post("/runners", async (req, reply) => {
    reply.code(201);
    return runners.createRunner(req.body);
  });
}

/** API utilisée par les runners, authentifiée par jeton (`Authorization: Bearer afr_…`). */
export async function runnerApiRoutes(app: FastifyInstance, { runners, bus }: Deps) {
  app.addHook("onRequest", async (req) => {
    req.runner = await runners.authenticate(bearer(req));
  });

  app.post("/jobs/claim", async (req, reply) => {
    const claimed = await runners.claimJob(req.runner!.id);
    if (!claimed) return reply.code(204).send();
    const { job, task } = claimed;
    bus.publish(task.projectId, { type: "task.updated", task });
    bus.publish(task.projectId, { type: "run.started", run: job.run });
    return job;
  });

  app.post<{ Params: { id: string } }>("/runs/:id/messages", async (req, reply) => {
    const message = await runners.postRunMessage(req.params.id, req.runner!.id, req.body);
    bus.publish(message.projectId, { type: "message.created", message });
    reply.code(201);
    return message;
  });

  app.post<{ Params: { id: string } }>("/runs/:id/finish", async (req) => {
    const { run, task } = await runners.finishRun(req.params.id, req.runner!.id, req.body);
    bus.publish(run.projectId, { type: "run.finished", run });
    bus.publish(task.projectId, { type: "task.updated", task });
    return run;
  });
}
