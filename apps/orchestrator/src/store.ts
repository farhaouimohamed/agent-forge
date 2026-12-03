import { and, asc, desc, eq, lt } from "drizzle-orm";
import {
  DEFAULT_TEAM,
  CreateProjectInputSchema,
  CreateTaskInputSchema,
  PostMessageInputSchema,
  UpdateTaskInputSchema,
  type ChatMessage,
  type Project,
  type Task,
} from "@agent-forge/shared";
import type { Db } from "./db/client.js";
import { messages, projects, tasks } from "./db/schema.js";

export class NotFoundError extends Error {}
export class ValidationError extends Error {}

type ProjectRow = typeof projects.$inferSelect;
type TaskRow = typeof tasks.$inferSelect;
type MessageRow = typeof messages.$inferSelect;

const toProject = (r: ProjectRow): Project => ({ ...r, createdAt: r.createdAt.toISOString() });

const toTask = (r: TaskRow): Task => ({
  ...r,
  assignee: r.assignee ?? null,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

const toMessage = (r: MessageRow): ChatMessage => ({ ...r, createdAt: r.createdAt.toISOString() });

const AGENTS = new Map(DEFAULT_TEAM.map((a) => [a.id, a]));

function assertKnownAgent(id: string, role?: string): void {
  const agent = AGENTS.get(id);
  if (!agent) throw new ValidationError(`Agent inconnu : ${id}`);
  if (role && agent.role !== role) {
    throw new ValidationError(`L'agent ${id} n'a pas le rôle ${role}`);
  }
}

export class Store {
  constructor(private readonly db: Db) {}

  async createProject(input: unknown): Promise<Project> {
    const data = CreateProjectInputSchema.parse(input);
    const [row] = await this.db.insert(projects).values(data).returning();
    return toProject(row!);
  }

  async listProjects(): Promise<Project[]> {
    const rows = await this.db.select().from(projects).orderBy(desc(projects.createdAt));
    return rows.map(toProject);
  }

  async getProject(id: string): Promise<Project> {
    const [row] = await this.db.select().from(projects).where(eq(projects.id, id));
    if (!row) throw new NotFoundError(`Projet introuvable : ${id}`);
    return toProject(row);
  }

  async createTask(projectId: string, input: unknown): Promise<Task> {
    await this.getProject(projectId);
    const data = CreateTaskInputSchema.parse(input);
    if (data.assignee?.kind === "agent") assertKnownAgent(data.assignee.id);
    const [row] = await this.db
      .insert(tasks)
      .values({ ...data, projectId })
      .returning();
    return toTask(row!);
  }

  async listTasks(projectId: string): Promise<Task[]> {
    await this.getProject(projectId);
    const rows = await this.db
      .select()
      .from(tasks)
      .where(eq(tasks.projectId, projectId))
      .orderBy(asc(tasks.createdAt));
    return rows.map(toTask);
  }

  async getTask(id: string): Promise<Task> {
    const [row] = await this.db.select().from(tasks).where(eq(tasks.id, id));
    if (!row) throw new NotFoundError(`Tâche introuvable : ${id}`);
    return toTask(row);
  }

  async updateTask(id: string, input: unknown): Promise<Task> {
    const data = UpdateTaskInputSchema.parse(input);
    if (data.assignee?.kind === "agent") assertKnownAgent(data.assignee.id);
    const [row] = await this.db
      .update(tasks)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(tasks.id, id))
      .returning();
    if (!row) throw new NotFoundError(`Tâche introuvable : ${id}`);
    return toTask(row);
  }

  async postMessage(projectId: string, input: unknown): Promise<ChatMessage> {
    await this.getProject(projectId);
    const data = PostMessageInputSchema.parse(input);
    if (data.from.kind === "agent") assertKnownAgent(data.from.id, data.from.role);
    if (data.taskId) {
      const task = await this.getTask(data.taskId).catch(() => null);
      if (task?.projectId !== projectId) {
        throw new ValidationError("La tâche citée n'appartient pas à ce projet");
      }
    }
    const [row] = await this.db
      .insert(messages)
      .values({ ...data, taskId: data.taskId ?? null, projectId })
      .returning();
    return toMessage(row!);
  }

  /** Messages d'un projet, du plus ancien au plus récent, paginés vers le passé avec `before`. */
  async listMessages(
    projectId: string,
    opts: { channel?: string; limit?: number; before?: string } = {},
  ): Promise<ChatMessage[]> {
    await this.getProject(projectId);
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const conditions = [eq(messages.projectId, projectId)];
    if (opts.channel) conditions.push(eq(messages.channel, opts.channel));
    if (opts.before) {
      const before = new Date(opts.before);
      if (Number.isNaN(before.getTime())) throw new ValidationError("Paramètre before invalide");
      conditions.push(lt(messages.createdAt, before));
    }
    const rows = await this.db
      .select()
      .from(messages)
      .where(and(...conditions))
      .orderBy(desc(messages.createdAt))
      .limit(limit);
    return rows.reverse().map(toMessage);
  }
}
