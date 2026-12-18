import { getAuthSnapshot } from './account';
// src/lib/offline/outbox.ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import { EventEmitter } from "events";
import * as FileSystem from "expo-file-system/legacy";
import { stageFile, purgeOrphanedStagedFiles } from "./fileStaging";

const OUTBOX_KEY = "nstp_offline_outbox";
export const OUTBOX_CHANGED_EVENT = "nstp:outbox-changed";

export const MAX_QUEUE_SIZE = 30;

export const outboxEvents = new EventEmitter();

export interface QueuedMutation {
  ownerId?: string;
  id: string;
  url: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  body?: any;
  formData?: {
    entries: Array<[string, string]>;
    files?: Array<{ key: string; name: string; type: string; uri: string }>;
  };
  tag: string;
  label?: string;
  createdAt: number;
  attempts: number;
  lastError?: string;
}

async function readAll(): Promise<QueuedMutation[]> {
  try {
    const raw = await AsyncStorage.getItem(OUTBOX_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as QueuedMutation[];
  } catch (e) {
    console.warn("outbox read failed", e);
    return [];
  }
}

async function writeAll(items: QueuedMutation[]): Promise<void> {
  await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
  outboxEvents.emit(OUTBOX_CHANGED_EVENT);
}

export function makeId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Add a mutation to the queue.
 * Throws QUEUE_FULL if the queue is at MAX_QUEUE_SIZE.
 */
async function queueMutationUnlocked(
  m: Omit<QueuedMutation, "id" | "createdAt" | "attempts">,
): Promise<string> {
  if (!m.ownerId) throw new Error('Sign in before saving offline changes.');
  const all = await readAll();

  if (all.length >= MAX_QUEUE_SIZE) {
    const err: any = new Error(
      `Offline queue is full (${MAX_QUEUE_SIZE} items). Please go online and sync before adding more.`,
    );
    err.code = "QUEUE_FULL";
    throw err;
  }

  // Stage any attached files to persistent storage
  if (m.formData?.files?.length) {
    const stagedFiles = await Promise.all(
      m.formData.files.map(async (f) => ({
        ...f,
        uri: await stageFile(f.uri, f.name),
      })),
    );
    m.formData = { ...m.formData, files: stagedFiles };
  }

  const item: QueuedMutation = {
    ...m,
    id: makeId(),
    createdAt: Date.now(),
    attempts: 0,
  };
  all.push(item);
  await writeAll(all);
  return item.id;
}

export async function listQueue(): Promise<QueuedMutation[]> {
  const owner = (await getAuthSnapshot())?.userId;
  return owner ? (await readAll()).filter(item => item.ownerId === owner) : [];
}

export async function queueCount(): Promise<number> {
  return (await listQueue()).length;
}

async function removeFromQueueUnlocked(id: string): Promise<void> {
  const all = await readAll();
  const item = all.find((i) => i.id === id);

  // Clean up staged files for this item
  if (item?.formData?.files?.length) {
    await Promise.all(item.formData.files.map((f) => purgeSingle(f.uri)));
  }

  await writeAll(all.filter((i) => i.id !== id));
}

async function clearQueueUnlocked(): Promise<void> {
  const owned = await listQueue();
  for (const item of owned) await removeFromQueueUnlocked(item.id);
}

async function markAttemptUnlocked(id: string, error?: string): Promise<void> {
  const all = await readAll();
  const idx = all.findIndex((i) => i.id === id);
  if (idx === -1) return;
  all[idx].attempts = (all[idx].attempts || 0) + 1;
  all[idx].lastError = error;
  await writeAll(all);
}

/**
 * Purge any staged files not referenced by the current queue.
 * Call after a successful flush.
 */
export async function purgeOrphanedFiles(): Promise<number> {
  const all = await readAll();
  const referenced: string[] = [];
  for (const item of all) {
    if (item.formData?.files?.length) {
      for (const f of item.formData.files) referenced.push(f.uri);
    }
  }
  return purgeOrphanedStagedFiles(referenced);
}

/**
 * Remove queued items older than `days` that have failed more than
 * `minAttempts` times. Call on app launch to prevent starvation.
 */
async function dropAbandonedItemsUnlocked(
  days: number = 7,
  minAttempts: number = 5,
): Promise<number> {
  const all = await readAll();
  const owner = (await getAuthSnapshot())?.userId;
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const keep: QueuedMutation[] = [];
  let dropped = 0;

  for (const item of all) {
    const stale = !!owner && item.ownerId === owner && item.createdAt < cutoff && (item.attempts || 0) > minAttempts;
    if (stale) {
      if (item.formData?.files?.length) {
        await Promise.all(item.formData.files.map((f) => purgeSingle(f.uri)));
      }
      dropped++;
    } else {
      keep.push(item);
    }
  }

  if (dropped > 0) await writeAll(keep);
  return dropped;
}

async function purgeSingle(uri: string): Promise<void> {
  try {
    const staging = `${FileSystem.documentDirectory}offline_queue/`;
    if (!uri.startsWith(staging)) return;
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists) await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {}
}

// ============================================================
// FormData serialization
// ============================================================
export function serializeFormData(fd: FormData): QueuedMutation["formData"] {
  const entries: Array<[string, string]> = [];
  const files: NonNullable<QueuedMutation["formData"]>["files"] = [];

  const parts: any[] = (fd as any)._parts || [];
  for (const [key, value] of parts) {
    if (typeof value === "object" && value?.uri) {
      files.push({
        key,
        name: value.name || "file",
        type: value.type || "application/octet-stream",
        uri: value.uri,
      });
    } else {
      entries.push([key, String(value)]);
    }
  }

  return { entries, files };
}

export function deserializeFormData(
  data: NonNullable<QueuedMutation["formData"]>,
): FormData {
  const fd = new FormData();
  for (const [k, v] of data.entries) fd.append(k, v);
  if (data.files) {
    for (const f of data.files) {
      fd.append(f.key, {
        uri: f.uri,
        name: f.name,
        type: f.type,
      } as any);
    }
  }
  return fd;
}
let mutationLock: Promise<unknown> = Promise.resolve();
function mutateQueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = mutationLock.then(operation);
  mutationLock = result.catch(() => {});
  return result;
}
export const queueMutation = (...args: Parameters<typeof queueMutationUnlocked>) => mutateQueue(() => queueMutationUnlocked(...args));
export const removeFromQueue = (...args: Parameters<typeof removeFromQueueUnlocked>) => mutateQueue(() => removeFromQueueUnlocked(...args));
export const clearQueue = () => mutateQueue(() => clearQueueUnlocked());
export const markAttempt = (...args: Parameters<typeof markAttemptUnlocked>) => mutateQueue(() => markAttemptUnlocked(...args));
export const dropAbandonedItems = (...args: Parameters<typeof dropAbandonedItemsUnlocked>) => mutateQueue(() => dropAbandonedItemsUnlocked(...args));
