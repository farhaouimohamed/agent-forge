import { EventEmitter } from "node:events";
import type { LiveEvent } from "@agent-forge/shared";

type Listener = (event: LiveEvent) => void;

/**
 * Bus d'événements en mémoire, par projet.
 * À remplacer par Redis pub/sub quand l'orchestrateur tournera sur plusieurs instances.
 */
export class EventBus {
  private readonly emitter = new EventEmitter().setMaxListeners(0);

  publish(projectId: string, event: LiveEvent): void {
    this.emitter.emit(projectId, event);
  }

  subscribe(projectId: string, listener: Listener): () => void {
    this.emitter.on(projectId, listener);
    return () => this.emitter.off(projectId, listener);
  }
}
