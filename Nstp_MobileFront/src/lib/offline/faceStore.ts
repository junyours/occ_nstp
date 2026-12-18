import {FACE_PIPELINE_VERSION} from '../../ml/facePipeline';
import {withCaptureAnchor} from './attendancePairs';
import { getAuthSnapshot } from './account';
// src/lib/offline/faceStore.ts
// Local storage for: face template (SecureStore), server-status meta,
// offline check-in queue, and the last-known active session (AsyncStorage).
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { FacePose } from "../../types/face";
import { decodeEmbedding, encodeEmbedding } from "../../ml/faceMatch";

export type TemplateSource = "server" | "local";
// "server" = mirrors what the server has.  "local" = registered offline, NOT uploaded yet.

export interface FaceTemplate {
  source: TemplateSource;
  confirmedAt: number; // last time the server confirmed this registration
  poses: Record<FacePose, Float32Array>;
}

interface StoredTemplate {
  v: 1;
  pipeline?: string;
  s: TemplateSource;
  c: number;
  p: Record<FacePose, string>;
}

export interface FaceMeta {
  serverHasFace: boolean | null; // null = never confirmed by server
  checkedAt: number;
}

export interface QueuedCheckIn {
  eventType?:'time_in'|'time_out';
  sessionVersion?:number;
  clockSuspect?:boolean;
  clientId: string; // idempotency key sent to the server
  classId: number | string;
  sessionId?: number | string;
  pipelineVersion?: string;
  embedding: string; // encoded probe embedding (server re-verifies it)
  capturedAt: number;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  localScore: number;
  status: "pending" | "rejected";
  reason?: string;
}

// ---------- change notifications ----------
const listeners = new Set<() => void>();
export function subscribeFaceState(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function notifyFaceState() {
  listeners.forEach((fn) => fn());
}

const safe = (id: string | number) => String(id).replace(/[^A-Za-z0-9._-]/g, "_");
const tplKey = (id: string | number) => `face_tpl_${safe(id)}`;
const metaKey = (id: string | number) => `face_meta_${safe(id)}`;
const queueKey = (id: string | number) => `face_queue_${safe(id)}`;
const SESSION_KEY = "face_active_session";
async function activeSessionKey(expectedOwner?:string) {
  const account = await getAuthSnapshot();
  if (!account) throw new Error('Sign in before caching an attendance session.');
  if(expectedOwner && account.userId!==expectedOwner)throw new Error('Account changed. Retry offline preparation.');
  return `${SESSION_KEY}_${safe(account.userId)}`;
}

// ---------- template ----------
export async function saveTemplate(
  userId: string | number,
  source: TemplateSource,
  poses: Record<FacePose, Float32Array>,
  confirmedAt = Date.now(),
) {
  const payload: StoredTemplate = {
    v: 1,
    pipeline: FACE_PIPELINE_VERSION,
    s: source,
    c: confirmedAt,
    p: {
      front: encodeEmbedding(poses.front),
      left: encodeEmbedding(poses.left),
      right: encodeEmbedding(poses.right),
    },
  };
  await SecureStore.setItemAsync(tplKey(userId), JSON.stringify(payload));
  notifyFaceState();
}

export async function loadTemplate(
  userId: string | number,
): Promise<FaceTemplate | null> {
  try {
    const raw = await SecureStore.getItemAsync(tplKey(userId));
    if (!raw) return null;
    const t = JSON.parse(raw) as StoredTemplate;
    if(t.pipeline!==FACE_PIPELINE_VERSION)return null;
    return {
      source: t.s,
      confirmedAt: t.c,
      poses: {
        front: decodeEmbedding(t.p.front),
        left: decodeEmbedding(t.p.left),
        right: decodeEmbedding(t.p.right),
      },
    };
  } catch {
    return null;
  }
}

export async function clearTemplate(userId: string | number) {
  await SecureStore.deleteItemAsync(tplKey(userId)).catch(() => {});
  notifyFaceState();
}

// ---------- meta ----------
export async function getMeta(userId: string | number): Promise<FaceMeta> {
  try {
    const raw = await AsyncStorage.getItem(metaKey(userId));
    if (raw) return JSON.parse(raw);
  } catch {}
  return { serverHasFace: null, checkedAt: 0 };
}

export async function setMeta(userId: string | number, meta: FaceMeta) {
  await AsyncStorage.setItem(metaKey(userId), JSON.stringify(meta));
  notifyFaceState();
}

// ---------- queue (serialised so UI + sync never clobber each other) ----------
let lock: Promise<unknown> = Promise.resolve();
function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = lock.then(fn, fn);
  lock = run.catch(() => {});
  return run;
}

export async function getQueue(
  userId: string | number,
): Promise<QueuedCheckIn[]> {
  try {
    const raw = await AsyncStorage.getItem(queueKey(userId));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function updateQueue(
  userId: string | number,
  fn: (q: QueuedCheckIn[]) => QueuedCheckIn[],
) {
  return withLock(async () => {
    const next = fn(await getQueue(userId));
    await AsyncStorage.setItem(queueKey(userId), JSON.stringify(next));
    notifyFaceState();
    return next;
  });
}

export const clearRejected = (userId: string | number) =>
  updateQueue(userId, (q) => q.filter((i) => i.status !== "rejected"));

// ---------- last-known active session (so offline scan still has a target) ----------
export async function cacheActiveSession(session: any,expectedOwner?:string) {
  await AsyncStorage.setItem(
    await activeSessionKey(expectedOwner),
    JSON.stringify({ session:withCaptureAnchor(session), cachedAt: Date.now() }),
  );
}
export async function clearCachedSession() {
  await AsyncStorage.removeItem(await activeSessionKey());
}
export async function getCachedSession(maxAgeMs = 6 * 60 * 60 * 1000) {
  try {
    const raw = await AsyncStorage.getItem(await activeSessionKey());
    if (!raw) return null;
    const { session, cachedAt } = JSON.parse(raw);
    return Number.isFinite(cachedAt) && Date.now() >= cachedAt && Date.now() - cachedAt <= maxAgeMs ? session : null;
  } catch {
    return null;
  }
}

/** Call on logout: biometric data shouldn't outlive the session on a shared phone. */
export async function clearFaceData(userId: string | number) {
  await clearTemplate(userId);
  await AsyncStorage.multiRemove([metaKey(userId), queueKey(userId), SESSION_KEY]);
  notifyFaceState();
}

// ---------- per-class active session cache (ClassDetailScreen offline fallback) ----------
const classSessionKey = async (classId: string | number,expectedOwner?:string) => {
  const account = await getAuthSnapshot();
  if (!account) throw new Error('Sign in before caching an attendance session.');
  if(expectedOwner && account.userId!==expectedOwner)throw new Error('Account changed. Retry offline preparation.');
  return `face_class_session_${safe(account.userId)}_${safe(classId)}`;
};

export async function cacheClassSession(classId: string | number, session: any,expectedOwner?:string) {
  await AsyncStorage.setItem(
    await classSessionKey(classId,expectedOwner),
    JSON.stringify({ session:withCaptureAnchor(session), cachedAt: Date.now() }),
  );
}
export async function clearCachedClassSession(classId: string | number) {
  await AsyncStorage.removeItem(await classSessionKey(classId));
}
export async function getCachedClassSession(
  classId: string | number,
  maxAgeMs = 3 * 60 * 60 * 1000,
) {
  try {
    const raw = await AsyncStorage.getItem(await classSessionKey(classId));
    if (!raw) return null;
    const { session, cachedAt } = JSON.parse(raw);
    return Number.isFinite(cachedAt) && Date.now() >= cachedAt && Date.now() - cachedAt <= maxAgeMs ? session : null;
  } catch {
    return null;
  }
}
