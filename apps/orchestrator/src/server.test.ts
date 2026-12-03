import { describe, expect, it } from "vitest";
import { buildServer } from "./server.js";

describe("orchestrateur", () => {
  it("répond sur /health", async () => {
    const res = await buildServer().inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok" });
  });

  it("liste les 9 agents de l'équipe par défaut", async () => {
    const res = await buildServer().inject({ method: "GET", url: "/agents" });
    expect(res.json()).toHaveLength(9);
  });
});
