import { z } from "zod";
import { ChatMessageSchema, ParticipantSchema, TASK_STATUSES } from "./messages.js";

export const ProjectSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(120),
  description: z.string().max(5_000),
  createdAt: z.string().datetime(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const CreateProjectInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(5_000).default(""),
});
export type CreateProjectInput = z.input<typeof CreateProjectInputSchema>;

/** Qui porte une tâche : un agent (par identifiant) ou un développeur humain. */
export const AssigneeSchema = z
  .object({ kind: z.enum(["agent", "human"]), id: z.string().min(1) })
  .nullable();
export type Assignee = z.infer<typeof AssigneeSchema>;

export const TaskSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  title: z.string().min(1).max(200),
  description: z.string().max(10_000),
  status: z.enum(TASK_STATUSES),
  assignee: AssigneeSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Task = z.infer<typeof TaskSchema>;

export const CreateTaskInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(10_000).default(""),
  status: z.enum(TASK_STATUSES).default("backlog"),
  assignee: AssigneeSchema.default(null),
});
export type CreateTaskInput = z.input<typeof CreateTaskInputSchema>;

export const UpdateTaskInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().max(10_000),
    status: z.enum(TASK_STATUSES),
    assignee: AssigneeSchema,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Aucun champ à modifier" });
export type UpdateTaskInput = z.input<typeof UpdateTaskInputSchema>;

export const PostMessageInputSchema = z.object({
  channel: z.string().trim().min(1).max(60).default("general"),
  from: ParticipantSchema,
  content: z.string().min(1).max(20_000),
  taskId: z.string().uuid().optional(),
});
export type PostMessageInput = z.input<typeof PostMessageInputSchema>;

export const RUN_STATUSES = [
  "running",
  "succeeded",
  "failed",
  "rate_limited",
  "interrupted",
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** Une exécution d'agent sur une tâche, réalisée par un runner. */
export const AgentRunSchema = z.object({
  id: z.string().uuid(),
  taskId: z.string().uuid(),
  projectId: z.string().uuid(),
  agentId: z.string().min(1),
  runnerId: z.string().uuid(),
  status: z.enum(RUN_STATUSES),
  sessionId: z.string().nullable(),
  summary: z.string().nullable(),
  error: z.string().nullable(),
  costUsd: z.number().nullable(),
  numTurns: z.number().int().nullable(),
  startedAt: z.string().datetime(),
  finishedAt: z.string().datetime().nullable(),
});
export type AgentRun = z.infer<typeof AgentRunSchema>;

export const RunnerSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(80),
  createdAt: z.string().datetime(),
  lastSeenAt: z.string().datetime().nullable(),
});
export type Runner = z.infer<typeof RunnerSchema>;

export const CreateRunnerInputSchema = z.object({ name: z.string().trim().min(1).max(80) });

/** Travail confié à un runner : la tâche, son projet, l'agent et la session Claude à reprendre. */
export const JobSchema = z.object({
  run: AgentRunSchema,
  task: TaskSchema,
  project: ProjectSchema,
  agentId: z.string().min(1),
  previousSessionId: z.string().nullable(),
});
export type Job = z.infer<typeof JobSchema>;

export const RunMessageInputSchema = z.object({
  content: z.string().min(1).max(20_000),
  channel: z.string().trim().min(1).max(60).default("general"),
});
export type RunMessageInput = z.input<typeof RunMessageInputSchema>;

export const FinishRunInputSchema = z.object({
  outcome: z.enum(["succeeded", "failed", "rate_limited", "interrupted"]),
  summary: z.string().max(20_000).optional(),
  error: z.string().max(5_000).optional(),
  sessionId: z.string().max(200).optional(),
  costUsd: z.number().nonnegative().optional(),
  numTurns: z.number().int().nonnegative().optional(),
});
export type FinishRunInput = z.input<typeof FinishRunInputSchema>;

/** Événements diffusés en temps réel aux clients abonnés à un projet. */
export const LiveEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("task.created"), task: TaskSchema }),
  z.object({ type: z.literal("task.updated"), task: TaskSchema }),
  z.object({ type: z.literal("message.created"), message: ChatMessageSchema }),
  z.object({ type: z.literal("run.started"), run: AgentRunSchema }),
  z.object({ type: z.literal("run.finished"), run: AgentRunSchema }),
]);
export type LiveEvent = z.infer<typeof LiveEventSchema>;
