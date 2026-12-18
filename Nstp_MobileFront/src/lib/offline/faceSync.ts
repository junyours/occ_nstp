import {FACE_PIPELINE_VERSION} from '../../ml/facePipeline';
import {assessFaceTemplateReadiness, type FaceReadiness} from './faceReadiness';
import {savePair,readPair} from './attendancePairs';
import { getAuthSnapshot } from './account';
import type { AxiosRequestConfig } from 'axios';
import type {RegistrationProgress} from '../../ml/registrationTiming';
// src/lib/offline/faceSync.ts
// Online is the source of truth. Local state is only trusted while offline,
// and every reconnect re-checks /student/face-status before anything is synced.
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";

import { api, studentApi } from "../../api/client";
import { attendanceCache } from "../../utils/attendanceCache";
import { decodeEmbedding, normalize, FACE_ATTENDANCE_POLICY } from "../../ml/faceMatch";
import type { FacePose } from "../../types/face";
import {
  clearTemplate,
  getMeta,
  getQueue,
  loadTemplate,
  notifyFaceState,
  saveTemplate,
  setMeta,
  subscribeFaceState,
  updateQueue,
} from "./faceStore";

type Poses = Record<FacePose, Float32Array>;
type UserId = string | number;

export async function isOnline() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const s = await Promise.race([
      NetInfo.fetch(),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 1500); }),
    ]);
    return !!s?.isConnected && s.isInternetReachable !== false;
  } catch { return false; }
  finally { if (timer) clearTimeout(timer); }
}
export const isNetworkError = (e: any) => !e?.response;
async function sameAccount(userId: UserId, token: string) {
  const current = await getAuthSnapshot();
  return current?.userId === String(userId) && current.token === token;
}

// ---------- server calls ----------
function registrationRevoked(error:any):boolean {
  return [403,404,409].includes(error?.response?.status)||[
    'FACE_PIPELINE_REVIEW_REQUIRED','FACE_TEMPLATE_REVIEW_REQUIRED','REGISTRATION_APPROVAL_REQUIRED',
    'REGISTRATION_APPROVAL_REVOKED','FACE_REGISTRATION_REVIEW_PENDING','FACE_REGISTRATION_REVOKED',
  ].includes(error?.response?.data?.code);
}
export async function fetchServerFaceStatus(config?: AxiosRequestConfig): Promise<boolean> {
  const res = await api.get("/student/face-status", { timeout: 6000, ...config });
  if (res.data?.data?.needs_review) throw Object.assign(new Error('Your older face registration needs an office review and a supervised new scan.'), {response:{status:409,data:{code:'FACE_PIPELINE_REVIEW_REQUIRED'}}});
  if(typeof res.data?.data?.has_face!=='boolean')throw Object.assign(new Error('The face service returned an unreadable status. Refresh online and try again.'),{code:'FACE_STATUS_INVALID'});
  return res.data.data.has_face;
}

// NEW endpoint (see backend notes): returns the student's OWN stored embeddings.
async function fetchServerTemplate(config?: AxiosRequestConfig): Promise<Poses | null> {
    const res = await api.get("/student/face-template", { timeout: 10000, ...config });
    if(res.data?.pipeline_version!==FACE_PIPELINE_VERSION)throw Object.assign(new Error('Your face registration needs an office review before offline use.'), {response:{status:409,data:{code:'FACE_PIPELINE_REVIEW_REQUIRED'}}});
    const d = res.data?.data;
    if (!['front', 'left', 'right'].every(pose => Array.isArray(d?.[pose]) && d[pose].length === 192 && d[pose].every((value: unknown) => typeof value === 'number' && Number.isFinite(value)))) throw Object.assign(new Error('The registered face is incomplete. Ask the office to review it.'), {response:{status:409,data:{code:'FACE_TEMPLATE_REVIEW_REQUIRED'}}});
    try { return {
      front: normalize(Float32Array.from(d.front)),
      left: normalize(Float32Array.from(d.left)),
      right: normalize(Float32Array.from(d.right)),
    }; } catch { throw Object.assign(new Error('The registered face template is invalid. Ask the office to review it.'), {response:{status:409,data:{code:'FACE_TEMPLATE_REVIEW_REQUIRED'}}}); }
}

// ---------- registration ----------
export type RegistrationState = "registered" | "pending" | "none";

/** Server answer wins when online; cached answer is used only when offline. */
export async function resolveRegistrationState(
  userId: UserId,
): Promise<RegistrationState> {
  const readiness = await ensureFaceReady(userId);
  if (readiness.ready) return 'registered';
  return (await loadTemplate(userId))?.source === "local" ? "pending" : "none";
}

/** Await server confirmation and the OWN-account template before claiming offline readiness. */
export async function ensureFaceReady(userId: UserId): Promise<FaceReadiness> {
  const auth = await getAuthSnapshot();
  if (!auth || auth.userId !== String(userId)) return {ready:false,code:'ACCOUNT_CHANGED',message:'Sign in again on the correct account.'};
  if (await isOnline()) {
    const report = await syncFaceData(userId);
    if (!(await sameAccount(userId, auth.token))) return {ready:false,code:'ACCOUNT_CHANGED',message:'Account changed. Refresh on the correct account.'};
    if (report.readiness) return report.readiness;
  }
  const active = await getAuthSnapshot();
  if (!active || active.userId !== auth.userId || active.token !== auth.token) return {ready:false,code:'ACCOUNT_CHANGED',message:'Account changed. Refresh on the correct account.'};
  return assessFaceTemplateReadiness(await loadTemplate(userId));
}

export type RegisterResult = "uploaded" | "uploaded_cache_pending" | "saved_offline" | "already_registered" | "review_pending";

/** Older callers cannot bypass combined ID + face review or activate local captures. */
export async function registerFace(
  userId: UserId,
  _poses: Poses,
  _onProgress?: (progress: RegistrationProgress) => void,
): Promise<RegisterResult> {
  const auth=await getAuthSnapshot();
  if(!auth||auth.userId!==String(userId))throw new Error('Sign in again before registering your face.');
  throw Object.assign(new Error('Submit your ID and all three face captures together for faculty approval.'), {
    response:{status:409,data:{code:'REGISTRATION_APPROVAL_REQUIRED',message:'Open face registration to submit the combined ID and face request. Pending captures cannot be used for attendance.'}},
  });
}

// ---------- sync ----------
export interface SyncReport {
  ok: boolean;
  serverHasFace: boolean | null;
  uploadedRegistration: boolean;
  discardedLocal: boolean;
  registrationRejected?: string;
  flushed: number;
  rejected: number;
  readiness?: FaceReadiness;
  pendingReason?: string;
}

const inFlight = new Map<string, Promise<SyncReport>>();
export function syncFaceData(userId: UserId): Promise<SyncReport> {
  const key = String(userId);
  let job = inFlight.get(key);
  if (!job) { job = runSync(userId).finally(() => { inFlight.delete(key); }); inFlight.set(key, job); }
  return job;
}

async function runSync(userId: UserId): Promise<SyncReport> {
  const report: SyncReport = {
    ok: false,
    serverHasFace: null,
    uploadedRegistration: false,
    discardedLocal: false,
    flushed: 0,
    rejected: 0,
  };
  const auth = await getAuthSnapshot();
  if (!auth || auth.userId !== String(userId)) return {...report,pendingReason:'Sign in again on the correct account to sync saved attendance.'};
  if (!(await isOnline())) return {...report,pendingReason:'Connect to the internet to sync saved attendance.'};
  const authConfig = {headers: {Authorization: `Bearer ${auth.token}`}};

  // 1) Ask the server first. Everything below depends on this answer.
  let has: boolean;
  try {
    has = await fetchServerFaceStatus(authConfig);
  } catch (err: any) {
    if (!(await sameAccount(userId, auth.token))) return report;
    if (registrationRevoked(err)) {
      // An explicit server revocation wins over a previously cached template.
      const existing = await loadTemplate(userId);
      if (existing?.source === 'server') await clearTemplate(userId);
      report.readiness = {ready:false,code:'FACE_REVIEW_REQUIRED',message:err.message};
    } else report.readiness = assessFaceTemplateReadiness(await loadTemplate(userId));
    report.pendingReason = registrationRevoked(err) ? err?.response?.data?.message || err.message || 'Ask the office to review the registered face before syncing.' : pendingSyncMessage(err);
    return report;
  }
  if (!(await sameAccount(userId, auth.token))) return report;
  // Metadata is a cache; a write failure cannot invalidate the fresh server answer.
  await setMeta(userId, { serverHasFace: has, checkedAt: Date.now() }).catch(()=>{});

  const local = await loadTemplate(userId);

  if (has) {
    // Server already has a face -> it wins. Drop any offline-only registration.
    if (local?.source === "local") report.discardedLocal = true;
    try { await refreshTemplateFromServer(userId, local?.source === "server" ? local : null, authConfig); }
    catch (err: any) {
      const cached = assessFaceTemplateReadiness(await loadTemplate(userId));
      const blocked=registrationRevoked(err);
      report.readiness = blocked
        ? {ready:false,code:'FACE_REVIEW_REQUIRED',message:err.message || 'The registered face needs an office review.'}
        : cached.ready ? cached : {ready:false,code:'TEMPLATE_DOWNLOAD_FAILED',message:'Your face is registered, but its offline copy could not be downloaded. Connect online and refresh offline setup.'};
      if(blocked){
        report.pendingReason=err?.response?.data?.message || err.message || 'Ask the office to review the registered face before syncing.';
        return report;
      }
      // Fresh server status still authorizes server-side verification of queued
      // probes. A transient reference-download/cache failure must not block it.
      // Keep the cached confirmation time unchanged when this refresh fails.
    }
  } else if (local?.source === "local") {
    // Legacy embedding-only drafts have no reviewed ID/photos and must never auto-activate.
    await clearTemplate(userId);
    report.discardedLocal=true;
    report.registrationRejected='Open face registration and submit your ID and three face captures together for faculty approval. Your older offline draft was not activated.';
    report.readiness={ready:false,code:'REGISTRATION_PENDING',message:report.registrationRejected};
  } else if (local?.source === "server") {
    // Had a server template but the server says no face anymore (admin reset).
    await clearTemplate(userId);
  }

  report.serverHasFace = has;
  report.ok = true;
  if (!(await sameAccount(userId, auth.token))) return {...report,ok:false,readiness:{ready:false,code:'ACCOUNT_CHANGED',message:'Account changed. Refresh on the correct account.'}};
  if(!report.readiness)report.readiness = assessFaceTemplateReadiness(await loadTemplate(userId));

  if (has) {
    const r = await flushQueue(userId, authConfig, auth.token);
    report.flushed = r.flushed;
    report.rejected = r.rejected;
    report.pendingReason = r.pendingReason;
  } else {
    const q = await getQueue(userId);
    const n = q.filter((i) => i.status === "pending").length;
    if (n > 0) {
      await updateQueue(userId, (items) =>
        items.map((i) =>
          i.status === "pending"
            ? { ...i, status: "rejected", reason: "Face registration is no longer active." }
            : i,
        ),
      );
      report.rejected = n;
    }
  }
  notifyFaceState();
  return report;
}

async function refreshTemplateFromServer(
  userId: UserId,
  existing: { poses: Poses } | null,
  config?: AxiosRequestConfig,
) {
  try {
    const fresh = await fetchServerTemplate(config);
    const current = await getAuthSnapshot();
    if (!current || current.userId !== String(userId) || config?.headers?.Authorization !== `Bearer ${current.token}`) throw new Error('Account changed. Refresh on the correct account.');
    if (fresh) await saveTemplate(userId, "server", fresh);
  } catch (err: any) {
    if (registrationRevoked(err)) await clearTemplate(userId);
    throw err;
  }
  // A failed refresh must never extend an old templateâ€™s offline expiry.
}

function pendingSyncMessage(error:any):string {
  const status=error?.response?.status;
  if(status===401)return 'Sign in again to sync the saved attendance scans.';
  if(error?.response?.data?.code==='PASSWORD_CHANGE_REQUIRED')return 'Update your password before syncing saved attendance.';
  if(status===429)return 'The attendance service is busy. Your saved scans will retry shortly.';
  if(status>=500)return 'The attendance service is temporarily unavailable. Your scans are still saved on this phone.';
  if(!error?.response)return 'Could not reach the attendance service. Your scans are still saved on this phone.';
  return 'Saved attendance could not be synced yet. Refresh and try again.';
}

async function flushQueue(userId: UserId, config: AxiosRequestConfig, token: string) {
  const out: {flushed:number;rejected:number;pendingReason?:string} = { flushed: 0, rejected: 0 };
  const current=()=>sameAccount(userId,token);
  const accountChanged=()=>{out.pendingReason='Account changed. Sync saved scans again on the correct account.';};
  const queue = (await getQueue(userId)).filter((i) => i.status === "pending").sort((a,b)=>(a.eventType==='time_out'?1:0)-(b.eventType==='time_out'?1:0)||a.capturedAt-b.capturedAt);

  for (const item of queue) {
    if (!(await current())) {accountChanged();break;}
    if (item.sessionId == null) {
      await markRejected(userId, item.clientId, 'This older queued check-in has no session id. Ask your instructor to review it.');
      out.rejected++; continue;
    }
    if(item.eventType==='time_out'){
      const remaining=await getQueue(userId);
      if(remaining.some(i=>i.status==='pending'&&String(i.sessionId)===String(item.sessionId)&&(i.eventType||'time_in')==='time_in'))continue;
      const pair=await readPair(userId,item.sessionId);
      if(pair.inSync==='rejected'){await markRejected(userId,item.clientId,'Time-in was rejected. Ask faculty to review both scans.');out.rejected++;continue;}
    }

    try {
      if (!(await current())) {accountChanged();break;}
      const res = await studentApi.checkIn({
        event_type:item.eventType||'time_in',session_version:item.sessionVersion??1,clock_suspect:item.clockSuspect??false,
        class_id: Number(item.classId),
        session_id: Number(item.sessionId),
        embedding: Array.from(decodeEmbedding(item.embedding)),
        pipeline_version: item.pipelineVersion || 'legacy',
        client_id: item.clientId,
        captured_at: new Date(item.capturedAt).toISOString(),
        offline: true,
        ...(item.latitude !== undefined && item.longitude !== undefined
          ? { latitude: item.latitude, longitude: item.longitude, accuracy: item.accuracy }
          : {}),
      }, config);

      if (!(await current())) {accountChanged();break;}
      if(res?.match===true&&(res.verified!==true||res.verification_policy!==FACE_ATTENDANCE_POLICY)){
        out.pendingReason='The attendance service needs the latest verification update. Your saved scans are waiting for that update.';
        break;
      }
      if(res?.match!==true&&res?.match!==false){
        out.pendingReason='The attendance service returned an unreadable result. Your saved scans will retry.';
        break;
      }
      if (res?.match === true) {
        await savePair(userId,item.sessionId,item.eventType||'time_in',res.data,item.capturedAt,'accepted');
        await updateQueue(userId, (q) => q.filter((i) => i.clientId !== item.clientId));
        if (item.sessionId !== undefined && item.eventType!=='time_out') {
          attendanceCache.markCheckedIn(item.sessionId, userId).catch?.(() => {});
        }
        out.flushed++;
      } else {
        await markRejected(userId, item.clientId, res?.message || "Face did not match on the server.");
        out.rejected++;
      }
    } catch (err: any) {
      if (!(await current())) {accountChanged();break;}
      const status = err?.response?.status;
      if (isNetworkError(err) || status === 401 || err?.response?.data?.code==='PASSWORD_CHANGE_REQUIRED' || status === 429 || status >= 500) {
        out.pendingReason=pendingSyncMessage(err);
        break; // retry later without losing captured attendance
      }
      await markRejected(userId, item.clientId, err?.response?.data?.message || "Rejected by server.");
      out.rejected++;
    }
  }
  return out;
}

const markRejected = async (userId: UserId, clientId: string, reason: string) => {
  const item=(await getQueue(userId)).find(i=>i.clientId===clientId);if(item?.sessionId!=null)await savePair(userId,item.sessionId,item.eventType||'time_in',{},item.capturedAt,'rejected');
  return updateQueue(userId, (q) =>
    q.map((i) => (i.clientId === clientId ? { ...i, status: "rejected", reason } : i)),
  );
};

// ---------- lifecycle ----------
export function startFaceSync(userId: UserId, onSynced?: (r: SyncReport) => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      const r = await syncFaceData(userId).catch(() => null);
      if (r && (r.flushed || r.rejected || r.uploadedRegistration || r.registrationRejected || r.pendingReason)) onSynced?.(r);
    }, 1500);
  };

  const unsubNet = NetInfo.addEventListener((s) => {
    if (s.isConnected && s.isInternetReachable !== false) schedule();
  });
  const appSub = AppState.addEventListener("change", (st) => st === "active" && schedule());
  const interval = setInterval(schedule, 2 * 60 * 1000); // retry after server/429 errors
  schedule();

  return () => {
    if (timer) clearTimeout(timer);
    clearInterval(interval);
    unsubNet();
    appSub.remove();
  };
}

// ---------- UI hook ----------
function emptyFaceOfflineState(signedIn:boolean) {
  return {pending:0,rejected:0,hasTemplate:false,offlineReady:false,
    readinessMessage:signedIn?'Checking the face saved on this phone.':'Sign in to view saved attendance.',
    serverHasFace:null as boolean|null};
}
export function useFaceOfflineState(userId?: UserId) {
  const owner=userId==null?null:String(userId);
  const [snapshot,setSnapshot]=useState({owner,value:emptyFaceOfflineState(owner!==null)});

  useEffect(() => {
    let alive=true,sequence=0;
    setSnapshot({owner,value:emptyFaceOfflineState(owner!==null)});
    if(owner===null)return()=>{alive=false;sequence++;};
    const load = async () => {
      const request=++sequence;
      const [q,tpl,meta]=await Promise.all([getQueue(owner),loadTemplate(owner),getMeta(owner)]);
      // A slower earlier storage read must not restore a count that was already
      // superseded by a newer queue notification or a different signed-in owner.
      if(!alive||request!==sequence)return;
      const readiness=assessFaceTemplateReadiness(tpl);
      setSnapshot({owner,value:{
        pending:q.filter(i=>i.status==='pending').length,
        rejected:q.filter(i=>i.status==='rejected').length,
        hasTemplate:!!tpl,offlineReady:readiness.ready,
        readinessMessage:readiness.message,serverHasFace:meta.serverHasFace,
      }});
    };
    void load();
    const unsub=subscribeFaceState(load);
    return()=>{alive=false;sequence++;unsub();};
  },[owner]);

  // Hide the old owner's values during render, before effect cleanup can run.
  return snapshot.owner===owner?snapshot.value:emptyFaceOfflineState(owner!==null);
}

/** True while a queued (not yet synced) check-in exists for this session. */
export function useHasPendingCheckIn(userId?: UserId, sessionId?: UserId | null) {
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (userId == null || sessionId == null) {
      setPending(false);
      return;
    }
    let alive = true;
    const load = async () => {
      const q = await getQueue(userId);
      if (alive) {
        setPending(
          q.some((i) => i.status === "pending" && i.eventType!=="time_out" && String(i.sessionId) === String(sessionId)),
        );
      }
    };
    load();
    const unsub = subscribeFaceState(load);
    return () => {
      alive = false;
      unsub();
    };
  }, [userId, sessionId]);
  return pending;
}
