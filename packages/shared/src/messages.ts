import { z } from "zod";
import { AGENT_ROLES } from "./agents.js";

/** Participant d'une discussion : agent IA, développeur humain ou utilisateur superviseur. */
export const ParticipantSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("agent"), id: z.string().min(1), role: z.enum(AGENT_ROLES) }),
  z.object({ kind: z.literal("human"), id: z.string().min(1) }),
  z.object({ kind: z.literal("supervisor"), id: z.string().min(1) }),
]);
export type Participant = z.infer<typeof ParticipantSchema>;

/** Message échangé sur le bus entre participants d'un projet. */
export const ChatMessageSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().min(1),
  channel: z.string().min(1),
  from: ParticipantSchema,
  content: z.string().min(1).max(20_000),
  createdAt: z.string().datetime(),
  taskId: z.string().uuid().nullable(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const TASK_STATUSES = [
  "backlog",
  "todo",
  "in-progress",
  "in-review",
  "testing",
  "done",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
