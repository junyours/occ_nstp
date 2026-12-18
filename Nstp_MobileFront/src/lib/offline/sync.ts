import { getAuthSnapshot } from './account';
// src/lib/offline/sync.ts
import NetInfo from "@react-native-community/netinfo";
import { API_URL } from "../../api/client";
import {
  listQueue,
  markAttempt,
  removeFromQueue,
  deserializeFormData,
  purgeOrphanedFiles,
  dropAbandonedItems,
  outboxEvents,
  OUTBOX_CHANGED_EVENT,
} from "./outbox";

export const SYNC_STARTED_EVENT = "nstp:sync-started";
export const SYNC_FINISHED_EVENT = "nstp:sync-finished";

let syncing = false;
let intervalId: any = null;
let unsubscribeNetInfo: (() => void) | null = null;

export async function flushQueue(): Promise<{
  success: number;
  failed: number;
}> {
  if (syncing) return { success: 0, failed: 0 };

  const state = await NetInfo.fetch();
  if (!state.isConnected || state.isInternetReachable === false) return { success: 0, failed: 0 };

  syncing = true;
  outboxEvents.emit(SYNC_STARTED_EVENT);

  let success = 0;
  let failed = 0;

  try {
    const items = await listQueue();
    if (items.length === 0) return { success, failed };

    const auth = await getAuthSnapshot();
    if (!auth) return { success, failed };
    const token = auth.token;

    for (const item of items) {
      if (item.ownerId !== auth.userId) continue;
      const current = await getAuthSnapshot();
      if (current?.userId !== auth.userId || current.token !== token) break;
      try {
        const headers: Record<string, string> = {
          Accept: "application/json",
        };
        if (token) headers["Authorization"] = `Bearer ${token}`;

        let body: any = undefined;

        if (item.formData) {
          body = deserializeFormData(item.formData);
        } else if (item.body !== undefined) {
          headers["Content-Type"] = "application/json";
          body = JSON.stringify(item.body);
        }

        const url = item.url.startsWith("http")
          ? item.url
          : `${API_URL}${item.url}`;

        const response = await fetch(url, {
          method: item.method,
          headers,
          body,
        });

        if (response.status === 401) {
          await markAttempt(item.id, "Unauthorized");
          failed++;
          break; // stop — user must re-authenticate
        }

        if (response.ok) {
          await removeFromQueue(item.id);
          success++;
        } else {
          const text = await response.text().catch(() => "");
          await markAttempt(
            item.id,
            `HTTP ${response.status}: ${text.slice(0, 200)}`,
          );
          failed++;
        }
      } catch (err: any) {
        await markAttempt(item.id, err?.message || "Network error");
        failed++;
      }
    }

    // Purge any staged files no longer referenced
    await purgeOrphanedFiles().catch(() => {});
  } finally {
    syncing = false;
    outboxEvents.emit(SYNC_FINISHED_EVENT, { success, failed });
    outboxEvents.emit(OUTBOX_CHANGED_EVENT);
  }

  return { success, failed };
}

export function startSyncEngine(): void {
  if (unsubscribeNetInfo) return;

  // Drop abandoned items once on startup
  dropAbandonedItems().catch(() => {});

  // Auto-sync on reconnect
  unsubscribeNetInfo = NetInfo.addEventListener((state) => {
    if (state.isConnected) {
      flushQueue().catch(() => {});
    }
  });

  // Periodic retry every 60 s while connected
  intervalId = setInterval(() => {
    NetInfo.fetch().then((state) => {
      if (state.isConnected) flushQueue().catch(() => {});
    });
  }, 60_000);

  // Run once on start
  flushQueue().catch(() => {});
}

export function stopSyncEngine(): void {
  if (unsubscribeNetInfo) {
    unsubscribeNetInfo();
    unsubscribeNetInfo = null;
  }
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

export function isSyncing(): boolean {
  return syncing;
}