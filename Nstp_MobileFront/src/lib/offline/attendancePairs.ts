import {attendanceWindow} from './attendanceWindow';
import AsyncStorage from '@react-native-async-storage/async-storage';
export type AttendanceEvent='time_in'|'time_out';
export interface PairReceipt {timeIn?:string;timeOut?:string;inSync?:string;outSync?:string;reviewStatus?:string}
const key=(user:string|number,session:string|number)=>`attendance_pair_${user}_${session}`;
let writes:Promise<unknown>=Promise.resolve();
export async function readPair(user:string|number,session:string|number):Promise<PairReceipt>{try{return JSON.parse(await AsyncStorage.getItem(key(user,session))||'{}')}catch{return {}}}
export function savePair(user:string|number,session:string|number,event:AttendanceEvent,data:any,capturedAt:number,sync:string){
 const run=writes.then(async()=>{const existing=await readPair(user,session);const time=event==='time_out'?(data?.check_out_at||new Date(capturedAt).toISOString()):(data?.check_in_at||new Date(capturedAt).toISOString());const next={...existing,...(event==='time_out'?{timeOut:time,outSync:sync}:{timeIn:time,inSync:sync}),reviewStatus:data?.review_status||existing.reviewStatus};await AsyncStorage.setItem(key(user,session),JSON.stringify(next));});writes=run.catch(()=>{});return run;
}
const clockRun=`${Date.now()}-${Math.random()}`;
export function withCaptureAnchor(session:any){return {...session,clock_anchor:session.server_now?{device:Date.now(),uptime:globalThis.performance?.now?.(),server:Date.parse(session.server_now),run:clockRun}:session.clock_anchor};}
export function clockSuspect(session:any,now=Date.now()) {const anchor=session.clock_anchor,uptime=globalThis.performance?.now?.();return !anchor||anchor.run!==clockRun||!Number.isFinite(anchor.server)||!Number.isFinite(anchor.uptime)||!Number.isFinite(uptime)||uptime<anchor.uptime||Math.abs(anchor.device-anchor.server)>120000||Math.abs((now-anchor.device)-(uptime-anchor.uptime))>120000;}
export async function saveSessions(user:string|number,sessions:any[]){const anchored=sessions.map(withCaptureAnchor);await AsyncStorage.setItem(`attendance_sessions_${user}`,JSON.stringify({savedAt:Date.now(),sessions:anchored}));return anchored;}
export async function readSessions(user:string|number){try{const data=JSON.parse(await AsyncStorage.getItem(`attendance_sessions_${user}`)||'null');return data&&Date.now()>=data.savedAt&&Date.now()-data.savedAt<=7*86400000?data.sessions:[]}catch{return []}}
export function pairState(session:any,local:PairReceipt={},now=Date.now()){
 const log=session.logs?.[0];const timeIn=log?.check_in_at||(local.inSync!=='rejected'?local.timeIn:undefined);const timeOut=log?.check_out_at||(local.outSync!=='rejected'?local.timeOut:undefined);const opens=Date.parse(session.scheduled_end||session.end_time);
 const window=attendanceWindow(session,now);const {cancelled,expired,available}=window;
 return {timeIn,timeOut,opens,cancelled,expired,pending:local.inSync==='pending'||local.outSync==='pending',rejected:local.inSync==='rejected'||local.outSync==='rejected',canIn:available&&!timeIn,canOut:available&&!!timeIn&&!timeOut&&Number.isFinite(opens)&&now>=opens,review:log?.review_status||local.reviewStatus||'pending'};
}
export {phtTime} from '../../utils/attendanceTime';
