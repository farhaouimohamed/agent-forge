import {
  AgentRunSchema,
  JobSchema,
  type AgentRun,
  type FinishRunInput,
  type Job,
} from "@agent-forge/shared";

export class OrchestratorError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Ce dont le worker a besoin côté orchestrateur (remplaçable dans les tests). */
export interface Orchestrator {
  claimJob(): Promise<Job | null>;
  postMessage(runId: string, content: string): Promise<void>;
  finishRun(runId: string, result: FinishRunInput): Promise<AgentRun>;
}

export class OrchestratorClient implements Orchestrator {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
  ) {}

  private async request(path: string, body?: unknown): Promise<Response> {
    const res = await fetch(new URL(path, this.baseUrl), {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.token}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new OrchestratorError(`${path} : HTTP ${res.status} ${detail}`.trim(), res.status);
    }
    return res;
  }

  async claimJob(): Promise<Job | null> {
    const res = await this.request("/runner/jobs/claim");
    if (res.status === 204) return null;
    return JobSchema.parse(await res.json());
  }

  async postMessage(runId: string, content: string): Promise<void> {
    await this.request(`/runner/runs/${runId}/messages`, { content });
  }

  async finishRun(runId: string, result: FinishRunInput): Promise<AgentRun> {
    const res = await this.request(`/runner/runs/${runId}/finish`, result);
    return AgentRunSchema.parse(await res.json());
  }
}
