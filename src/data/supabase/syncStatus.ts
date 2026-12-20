import { useSyncExternalStore } from 'react';

export type SyncState = 'local' | 'syncing' | 'synced' | 'offline_cache' | 'error';

export interface SyncStatusSnapshot {
  state: SyncState;
  lastSyncedAt: string | null;
  errorMessage: string | null;
  pendingOfflineChanges: number;
}

const initialSnapshot: SyncStatusSnapshot = {
  state: 'local',
  lastSyncedAt: null,
  errorMessage: null,
  pendingOfflineChanges: 0,
};

let snapshot: SyncStatusSnapshot = initialSnapshot;
const listeners = new Set<() => void>();

function emit(next: SyncStatusSnapshot) {
  snapshot = next;
  listeners.forEach((l) => l());
}

export function getSyncStatus(): SyncStatusSnapshot {
  return snapshot;
}

export function subscribeSyncStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setSyncLocal(): void {
  emit({
    state: 'local',
    lastSyncedAt: null,
    errorMessage: null,
    pendingOfflineChanges: 0,
  });
}

export function setSyncing(): void {
  emit({
    ...snapshot,
    state: 'syncing',
    errorMessage: null,
  });
}

export function markSyncSuccess(): void {
  emit({
    state: 'synced',
    lastSyncedAt: new Date().toISOString(),
    errorMessage: null,
    pendingOfflineChanges: 0,
  });
}

export function markSyncOfflineCache(didQueueWrite = false): void {
  emit({
    ...snapshot,
    state: 'offline_cache',
    errorMessage: null,
    pendingOfflineChanges: snapshot.pendingOfflineChanges + (didQueueWrite ? 1 : 0),
  });
}

export function markSyncError(err: unknown): void {
  const message =
    err instanceof Error
      ? err.message
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message ?? 'Error de sincronización.')
        : 'Error de sincronización.';
  emit({
    ...snapshot,
    state: 'error',
    errorMessage: message,
  });
}

export function useSyncStatus(): SyncStatusSnapshot {
  return useSyncExternalStore(subscribeSyncStatus, getSyncStatus, () => initialSnapshot);
}
