import {attendanceWindow} from './attendanceWindow';
import {pairState, type PairReceipt} from './attendancePairs';

/** Keep an unfinished time-out ahead of a newer time-in broadcast. */
export function selectAttendanceSession(sessions:any[], classId?:number, now=Date.now()) {
  return sessions.filter(s=>(classId==null||Number(s.class_id)===classId)&&attendanceWindow(s,now).available)
    .sort((a,b)=>{
      const unfinished=(s:any)=>{const state=pairState(s,s.local??{},now);return state.timeIn&&!state.timeOut?1:0;};
      return unfinished(b)-unfinished(a)||Date.parse(b.scheduled_start||b.start_time)-Date.parse(a.scheduled_start||a.start_time)||Number(b.id)-Number(a.id);
    })[0]??null;
}

/** The records endpoint includes only the authenticated student's log. */
export function downloadedTimeIn(session:any, local:PairReceipt={}) {
  return session?.logs?.[0]?.check_in_at||(local.inSync!=='rejected'?local.timeIn:undefined);
}
