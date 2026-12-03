import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { makeJob } from "./test-fixtures.js";

const calls: { prompt: string; options: Options }[] = [];
type Script = Partial<SDKMessage>[] | Error;
/** Une réponse scriptée par appel à query(), consommées dans l'ordre. */
let scripts: Script[] = [];
let script: Script = [];

vi.mock("@anthropic-ai/claude-agent-sdk", () => ({
  query: ({ prompt, options }: { prompt: string; options: Options }) => {
    calls.push({ prompt, options });
    const messages = scripts.shift() ?? script;
    return (async function* () {
      if (messages instanceof Error) throw messages;
      for (const m of messages) yield m;
    })();
  },
}));

const { ClaudeExecutor } = await import("./claude-executor.js");

const executor = new ClaudeExecutor({ model: "claude-opus-5-5", effort: "high", maxTurns: 10 });
const ctx = () => {
  const texts: string[] = [];
  return {
    texts,
    cwd: "/tmp/projet",
    signal: new AbortController().signal,
    onText: (t: string) => texts.push(t),
  };
};

const assistant = (text: string, parent: string | null = null) =>
  ({
    type: "assistant",
    session_id: "s1",
    parent_tool_use_id: parent,
    message: { content: [{ type: "text", text }] },
  }) as unknown as SDKMessage;

const success = {
  type: "result",
  subtype: "success",
  is_error: false,
  result: "Endpoints créés",
  total_cost_usd: 0.25,
  num_turns: 4,
  session_id: "s1",
} as unknown as SDKMessage;

beforeEach(() => {
  calls.length = 0;
});

describe("ClaudeExecutor", () => {
  it("configure l'agent avec les outils de son rôle et son espace de travail", async () => {
    script = [success];
    await executor.run(makeJob(), ctx());
    const { options, prompt } = calls[0]!;
    expect(prompt).toContain("Tâche : API panier");
    expect(options).toMatchObject({
      cwd: "/tmp/projet",
      model: "claude-opus-5-5",
      permissionMode: "dontAsk",
      settingSources: ["project"],
    });
    expect(options.tools).toEqual(["Read", "Glob", "Grep", "Write", "Edit", "Bash"]);
    expect(options.systemPrompt).toMatchObject({ type: "preset", preset: "claude_code" });
  });

  it("donne au réviseur un accès sans écriture", async () => {
    script = [success];
    await executor.run(makeJob({ agentId: "sentinel" }), ctx());
    expect(calls[0]!.options.tools).not.toContain("Write");
    expect(calls[0]!.options.tools).not.toContain("Edit");
  });

  it("relaie les textes de l'agent principal et renvoie le résultat", async () => {
    script = [assistant("Je regarde le schéma"), assistant("sous-agent", "tool_1"), success];
    const c = ctx();
    const result = await executor.run(makeJob(), c);
    expect(c.texts).toEqual(["Je regarde le schéma"]);
    expect(result).toEqual({
      outcome: "succeeded",
      summary: "Endpoints créés",
      sessionId: "s1",
      costUsd: 0.25,
      numTurns: 4,
    });
  });

  it("reprend la session précédente de l'agent, et repart de zéro si elle a disparu", async () => {
    script = [success];
    await executor.run(makeJob({ previousSessionId: "ancienne" }), ctx());
    expect(calls[0]!.options.resume).toBe("ancienne");

    calls.length = 0;
    scripts = [new Error("session introuvable"), [success]];
    const result = await executor.run(makeJob({ previousSessionId: "perdue" }), ctx());
    expect(result.outcome).toBe("succeeded");
    expect(calls.map((c) => c.options.resume)).toEqual(["perdue", undefined]);
  });

  it("signale une limite de quota avec l'heure de reprise", async () => {
    script = [
      {
        type: "rate_limit_event",
        session_id: "s1",
        rate_limit_info: { status: "rejected", resetsAt: 1_800_000_000 },
      } as unknown as SDKMessage,
      {
        ...success,
        subtype: "error_during_execution",
        is_error: true,
        errors: ["429"],
      } as unknown as SDKMessage,
    ];
    const result = await executor.run(makeJob(), ctx());
    expect(result.outcome).toBe("rate_limited");
    expect(result.retryAt).toEqual(new Date(1_800_000_000_000));
  });

  it("signale un échec avec les erreurs du SDK", async () => {
    script = [
      {
        ...success,
        subtype: "error_max_turns",
        is_error: true,
        errors: ["trop de tours"],
      } as unknown as SDKMessage,
    ];
    const result = await executor.run(makeJob(), ctx());
    expect(result).toMatchObject({ outcome: "failed", error: "error_max_turns : trop de tours" });
  });
});
