import type { EventBus, GameEventMap } from './contracts';

export class TypedEventBus implements EventBus {
  private readonly listeners = new Map<
    keyof GameEventMap,
    Set<(payload: GameEventMap[keyof GameEventMap]) => void>
  >();
  on<K extends keyof GameEventMap>(event: K, handler: (payload: GameEventMap[K]) => void) {
    let bucket = this.listeners.get(event);
    if (!bucket) this.listeners.set(event, (bucket = new Set()));
    // Only the matching event can dispatch this bucket.
    bucket.add(handler as (payload: GameEventMap[keyof GameEventMap]) => void);
    return () => this.off(event, handler);
  }
  off<K extends keyof GameEventMap>(event: K, handler: (payload: GameEventMap[K]) => void) {
    this.listeners.get(event)?.delete(handler as (payload: GameEventMap[keyof GameEventMap]) => void);
  }
  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]) {
    // Changes during dispatch apply to the next event.
    for (const fn of [...(this.listeners.get(event) ?? [])]) fn(payload);
  }
}
export function createEventBus(): EventBus {
  return new TypedEventBus();
}
