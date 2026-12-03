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

/** Événements diffusés en temps réel aux clients abonnés à un projet. */
export const LiveEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("task.created"), task: TaskSchema }),
  z.object({ type: z.literal("task.updated"), task: TaskSchema }),
  z.object({ type: z.literal("message.created"), message: ChatMessageSchema }),
]);
export type LiveEvent = z.infer<typeof LiveEventSchema>;
