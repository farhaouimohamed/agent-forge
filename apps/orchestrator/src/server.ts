import Fastify from "fastify";
import { DEFAULT_TEAM } from "@agent-forge/shared";

export function buildServer() {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });

  app.get("/health", async () => ({ status: "ok" }));

  app.get("/agents", async () => DEFAULT_TEAM);

  return app;
}
