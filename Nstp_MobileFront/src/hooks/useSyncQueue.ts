// src/hooks/useSyncQueue.ts
import { useEffect, useState, useCallback } from "react";
import {
  listQueue,
  queueCount,
  clearQueue,
  removeFromQueue,
  outboxEvents,
  OUTBOX_CHANGED_EVENT,
  type QueuedMutation,
} from "../lib/offline/outbox";
import {
  flushQueue,
  SYNC_STARTED_EVENT,
  SYNC_FINISHED_EVENT,
} from "../lib/offline/sync";

export function useSyncQueue() {
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<QueuedMutation[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setCount(await queueCount());
      setItems(await listQueue());
    } catch {}
  }, []);

  useEffect(() => {
    refresh();

    const onChange = () => refresh();
    const onStart = () => setSyncing(true);
    const onEnd = () => {
      setSyncing(false);
      refresh();
    };

    outboxEvents.on(OUTBOX_CHANGED_EVENT, onChange);
    outboxEvents.on(SYNC_STARTED_EVENT, onStart);
    outboxEvents.on(SYNC_FINISHED_EVENT, onEnd);

    return () => {
      outboxEvents.off(OUTBOX_CHANGED_EVENT, onChange);
      outboxEvents.off(SYNC_STARTED_EVENT, onStart);
      outboxEvents.off(SYNC_FINISHED_EVENT, onEnd);
    };
  }, [refresh]);

  const flush = useCallback(async () => {
    setLastError(null);
    try {
      const res = await flushQueue();
      await refresh();
      return res;
    } catch (err: any) {
      setLastError(err?.message || "Sync failed");
      return { success: 0, failed: 0 };
    }
  }, [refresh]);

  const clear = useCallback(async () => {
    await clearQueue();
    await refresh();
  }, [refresh]);

  const remove = useCallback(
    async (id: string) => {
      await removeFromQueue(id);
      await refresh();
    },
    [refresh],
  );

  return { count, items, syncing, lastError, flush, clear, remove, refresh };
}