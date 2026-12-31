import type { WorldSaveSnapshot } from '../core/contracts';

const database = 'dk_minecraft_unified_db',
  store = 'worlds',
  prefix = database + ':' + store + ':';
const memory = new Map<string, WorldSaveSnapshot | null>();

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = globalThis.indexedDB.open(database, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'slotId' });
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Database blocked'));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) db.close();
      else resolve(db);
    };
  });
}
async function transaction<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      tx.onabort = () => reject(tx.error);
      const request = run(tx.objectStore(store));
      // A successful request can still be rolled back until the transaction commits.
      tx.oncomplete = () => resolve(request.result);
    });
  } finally {
    db.close();
  }
}
function backup(id: string, value: WorldSaveSnapshot | null) {
  try {
    globalThis.localStorage.setItem(prefix + id, JSON.stringify(value));
    memory.delete(id);
  } catch {
    memory.set(id, value);
  }
}
function clearBackup(id: string) {
  memory.delete(id);
  try {
    globalThis.localStorage.removeItem(prefix + id);
  } catch {
    /* Storage is disabled. */
  }
}
function readBackup(id: string): WorldSaveSnapshot | null | undefined {
  if (memory.has(id)) return memory.get(id);
  try {
    const raw = globalThis.localStorage.getItem(prefix + id);
    if (raw === null) return undefined;
    const snapshot: WorldSaveSnapshot | null = JSON.parse(raw);
    if (snapshot === null || snapshot.slotId === id) return snapshot;
  } catch {
    /* Ignore a corrupt slot without losing the others. */
  }
}
export class WorldStorage {
  async recoverPending() {
    let ls: Storage;
    const keys: string[] = [];
    try {
      ls = globalThis.localStorage;
      for (let i = 0; i < ls.length; i++) {
        const key = ls.key(i);
        if (key?.startsWith('dk.pending.')) keys.push(key);
      }
    } catch {
      return;
    }
    for (const key of keys) {
      try {
        const raw = ls.getItem(key);
        if (!raw) continue;
        const saved: WorldSaveSnapshot = JSON.parse(raw);
        if (
          !saved?.slotId || 'dk.pending.' + saved.slotId !== key ||
          !Number.isFinite(saved.updatedAt) || typeof saved.name !== 'string' ||
          !saved.player?.dimension || !Array.isArray(saved.hotbar) || !Array.isArray(saved.inventory)
        ) continue;
        const old = await this.loadWorld(saved.slotId);
        if (!old || old.updatedAt < saved.updatedAt) await this.saveWorld(saved);
        if (ls.getItem(key) === raw) ls.removeItem(key);
      } catch {
        // An interrupted write must not prevent recovery of other slots.
      }
    }
  }
  async saveWorld(snapshot: WorldSaveSnapshot) {
    const copy = structuredClone(snapshot);
    try {
      await transaction('readwrite', (s) => s.put(copy));
      clearBackup(copy.slotId);
    } catch {
      backup(copy.slotId, copy);
    }
  }
  async loadWorld(slotId: string): Promise<WorldSaveSnapshot | null> {
    const fallback = readBackup(slotId);
    if (fallback !== undefined) return structuredClone(fallback);
    try {
      return (await transaction<WorldSaveSnapshot | undefined>('readonly', (s) => s.get(slotId))) ?? null;
    } catch {
      return null;
    }
  }
  async listWorlds(): Promise<WorldSaveSnapshot[]> {
    const slots = new Map<string, WorldSaveSnapshot>();
    try {
      const rows = await transaction<WorldSaveSnapshot[]>('readonly', (s) => s.getAll());
      for (const row of rows) slots.set(row.slotId, row);
    } catch {
      /* Include fallback saves when IndexedDB is unavailable. */
    }
    const ids = new Set(memory.keys());
    try {
      const ls = globalThis.localStorage;
      for (let i = 0; i < ls.length; i++) {
        const key = ls.key(i);
        if (key?.startsWith(prefix)) ids.add(key.slice(prefix.length));
      }
    } catch {
      /* Memory only. */
    }
    for (const id of ids) {
      const saved = readBackup(id);
      if (saved === null) slots.delete(id);
      else if (saved) slots.set(id, structuredClone(saved));
    }
    return Array.from(slots.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  deleteWorld(slotId: string) {
    return this.deleteWorlds([slotId]);
  }
  async deleteWorlds(slotIds: string[]) {
    const ids = [...new Set(slotIds)];
    if (!ids.length) return;
    let tombstone = false;
    try {
      await transaction('readwrite', (s) => {
        // Queue every request synchronously. The helper waits for the whole commit.
        const first = s.delete(ids[0]);
        for (let i = 1; i < ids.length; i++) s.delete(ids[i]);
        return first;
      });
    } catch {
      // Hide stale IndexedDB rows if the database is temporarily unavailable.
      try {
        tombstone = !!globalThis.indexedDB;
      } catch {
        tombstone = true;
      }
    }
    for (const id of ids) {
      if (tombstone) backup(id, null);
      else clearBackup(id);
      try {
        globalThis.localStorage.removeItem('dk.pending.' + id);
      } catch {
        /* Local storage is disabled. */
      }
    }
  }
}
