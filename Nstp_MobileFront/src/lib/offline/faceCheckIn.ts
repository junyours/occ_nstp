import {assessFaceTemplateReadiness} from './faceReadiness';
import {attendanceWindow} from './attendanceWindow';
import {downloadedTimeIn} from './attendanceSessionSelection';
import {FACE_PIPELINE_VERSION} from '../../ml/facePipeline';
import {savePair,readPair,clockSuspect,type AttendanceEvent} from './attendancePairs';
import {attendanceCache} from '../../utils/attendanceCache';
import {getAuthSnapshot} from './account';
// src/lib/offline/faceCheckIn.ts
// Drop-in replacement for studentApi.checkIn(). Returns the same response shape
// the screens already handle ({ match, confidence, message, location_status, data }).
import { studentApi } from "../../api/client";
import { matchTemplate, OFFLINE_MATCH_THRESHOLD, encodeEmbedding, FACE_ATTENDANCE_POLICY } from "../../ml/faceMatch";
import { loadTemplate, updateQueue, getQueue, notifyFaceState } from "./faceStore";
import { isNetworkError, isOnline } from "./faceSync";

/** Offline verification is only allowed this long after the server last confirmed the face. */
export {MAX_OFFLINE_DAYS} from './faceReadiness';

export interface SubmitCheckInInput {
  eventType?:AttendanceEvent;
  capturedAt?:number;
  userId: string | number;
  classId: number | string;
  sessionId?: number | string;
  embedding: Float32Array;
  location?: { latitude: number; longitude: number; accuracy?: number };
  session?: {
    rules_version?:number;
    id?: number | string;
    class_id?: number | string;
    status?: string;
    scheduled_start?: string | null;
    scheduled_end?: string | null;
    start_time?: string | null;
    end_time?: string | null;
    require_location?: boolean;
    latitude?: number | null;
    longitude?: number | null;
    geofence_radius?: number;
    logs?: Array<{check_in_at?:string|null;check_out_at?:string|null}>;
  };
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export async function submitCheckIn(input: SubmitCheckInInput): Promise<any> {
  input.capturedAt??=Date.now();
  if(!Number.isFinite(input.capturedAt))throw new Error('Invalid capture time. Check the phone clock and scan again.');
  const { classId, embedding, location } = input;
  const auth=await getAuthSnapshot();if(!auth||auth.userId!==String(input.userId))throw new Error('Sign in again before scanning.');
  if(input.eventType==='time_out'){const opens=Date.parse(input.session?.scheduled_end||input.session?.end_time||'');if(!Number.isFinite(opens)||input.capturedAt<opens)throw new Error('Time-out is locked until the scheduled session end.');}


  const pendingIn=input.eventType==='time_out'&&(await getQueue(input.userId)).some(i=>i.status==='pending'&&String(i.sessionId)===String(input.sessionId)&&(i.eventType||'time_in')==='time_in');
  if (!pendingIn && await isOnline()) {
    try {
      const result = await studentApi.checkIn({
        event_type:input.eventType||'time_in',session_version:input.session?.rules_version??1,
        class_id: classId,
        session_id: input.sessionId,
        embedding: Array.from(embedding),
        pipeline_version: FACE_PIPELINE_VERSION,
        ...(location ? location : {}),
      } as any,{headers:{Authorization:`Bearer ${auth.token}`}});
      const activeAuth=await getAuthSnapshot();
      if(!activeAuth||activeAuth.userId!==auth.userId||activeAuth.token!==auth.token)throw new Error('Account changed. Scan again on the correct account.');
      if(result?.match===true&&(result.verified!==true||result.verification_policy!==FACE_ATTENDANCE_POLICY))throw Object.assign(new Error('The attendance service needs the latest verification update. Ask the NSTP office to deploy it before scanning again.'),{response:{status:409,data:{code:'FACE_SERVICE_UPDATE_REQUIRED',message:'The attendance service needs an update. No scan was accepted by this app.'}}});
      if(result?.match===true&&input.sessionId!=null){await savePair(input.userId,input.sessionId,input.eventType||'time_in',result.data,Date.now(),'accepted');if(input.eventType!=='time_out')await attendanceCache.markCheckedIn(input.sessionId,input.userId)}
      return {...result,match:result?.match===true};
    } catch (err) {
      if (!isNetworkError(err) && ![429,500,502,503,504].includes((err as any)?.response?.status)) throw err; // real server answer -> let the screen show it
      // network dropped mid-request -> fall back to offline
    }
  }
  return verifyOffline(input);
}

async function verifyOffline(input: SubmitCheckInInput) {
  const { userId, classId, sessionId, embedding, location, session } = input;

  const accountAtStart=await getAuthSnapshot();
  if(!accountAtStart||accountAtStart.userId!==String(userId))throw new Error('Account changed. Sign in again.');
  const capturedAt = input.capturedAt??Date.now();
  const eventType=input.eventType||'time_in';
  if(eventType==='time_out'&&sessionId!=null){const pair=await readPair(userId,sessionId);const timeIn=downloadedTimeIn(session,pair);if(!timeIn&&!(pair.inSync!=='rejected'&&await attendanceCache.hasCheckedIn(sessionId,userId)))throw new Error('Time in before recording time out.');if(timeIn&&capturedAt<Date.parse(timeIn))throw new Error('Check the phone clock: time-out cannot precede time-in.');}
  if (!sessionId || !session || String(session.id) !== String(sessionId) ||
      (session.class_id != null && String(session.class_id) !== String(classId))) {
    throw new Error('Download this attendance session while online before scanning offline.');
  }
  const start = session.scheduled_start || session.start_time;
  const end = session.scheduled_end || session.end_time;
  if (session.status === 'cancelled' || !start || !end || !Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end)) ||
      capturedAt < Date.parse(start)) {
    throw new Error('This attendance session is not currently open.');
  }
  const window=attendanceWindow(session,capturedAt);
  if(!window.available)throw new Error(window.cancelled?'This attendance session was cancelled.':window.expired?'This session is inactive. New scans closed at midnight Philippine time.':'This attendance session has not opened.');
  if (embedding.length !== 192 || !Array.from(embedding).every(Number.isFinite)) throw new Error('Could not read a valid face. Try again.');
  if (session.require_location && (!location || session.latitude == null || session.longitude == null)) {
    throw new Error('GPS and a downloaded venue location are required for this attendance session.');
  }

  const tpl = await loadTemplate(userId);
  const readiness = assessFaceTemplateReadiness(tpl);
  if (!readiness.ready || !tpl) throw new Error(readiness.message);

  const { score } = matchTemplate(embedding, tpl.poses);
  if (score < OFFLINE_MATCH_THRESHOLD) {
    return {
      match: false,
      code: 'FACE_NOT_MATCHED',
      confidence: Math.max(0, score),
      offline: true,
      message: "Face not recognized (offline). Try again.",
    };
  }

  // Provisional geofence check (the server re-checks on sync)
  if (
    session?.require_location &&
    location &&
    session.latitude != null &&
    session.longitude != null
  ) {
    const radius = session.geofence_radius ?? 100;
    const distance = haversineMeters(
      location.latitude,
      location.longitude,
      Number(session.latitude),
      Number(session.longitude),
    );
    if (distance > radius) {
      return {
        match: false,
        confidence: score,
        offline: true,
        location_status: { enabled: true, within: false, distance, radius },
        message: `You are ${Math.round(distance)}m away. Please move within ${radius}m.`,
      };
    }
  }

  const existing = (await getQueue(userId)).find(
    (i) => i.status === "pending" && String(i.classId) === String(classId) && String(i.sessionId) === String(sessionId) && (i.eventType||'time_in')===eventType,
  );
  const clientId =
    existing?.clientId ??
    `${String(userId)}-${capturedAt}-${Math.random().toString(36).slice(2, 10)}`;

  const accountNow=await getAuthSnapshot();
  if(!accountNow||accountNow.userId!==accountAtStart.userId||accountNow.token!==accountAtStart.token)throw new Error('Account changed. Scan again.');
  if (!existing) {
    await updateQueue(userId, (q) => [
      ...q,
      {
        clientId,
        eventType,sessionVersion:session.rules_version??1,clockSuspect:clockSuspect(session,capturedAt),
        classId,
        sessionId,
        embedding: encodeEmbedding(embedding),
        pipelineVersion: FACE_PIPELINE_VERSION,
        capturedAt,
        ...(location ?? {}),
        localScore: score,
        status: "pending",
      },
    ]);
  }
  if(sessionId!=null){await savePair(userId,sessionId,eventType,{},existing?.capturedAt??capturedAt,'pending')}
  notifyFaceState();

  return {
    match: false,
    verified: false,
    code: 'FACE_PENDING_SERVER',
    queued: true,
    offline: true,
    confidence: score,
    message: "Saved provisionally offline. The server must verify this face before attendance is accepted.",
    data: {
      id: clientId,
      offline: true,
      pending_sync: true,
      review_status: "pending",
      class_id: classId,
      session_id: sessionId,
      ...(eventType==='time_out'?{check_out_at:new Date(existing?.capturedAt??capturedAt).toISOString()}:{check_in_at:new Date(existing?.capturedAt??capturedAt).toISOString()}),
    },
  };
}
