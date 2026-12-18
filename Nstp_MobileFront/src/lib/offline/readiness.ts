import {assessFaceTemplateReadiness} from './faceReadiness';
import {attendanceWindow} from './attendanceWindow';
export interface ReadinessInput {now:number;template:{source:string;confirmedAt:number}|null;session:any;classId?:number;camera:boolean;gpsPermission:boolean;gpsEnabled:boolean;model:boolean}
export function assessReadiness(input:ReadinessInput){
 const {now,template,session}=input;const reasons:string[]=[];
 const face=assessFaceTemplateReadiness(template,now);
 if(!face.ready)reasons.push(face.message);
 if(!session?.id||!session.class_id||(input.classId&&Number(session.class_id)!==input.classId))reasons.push('Download an attendance session for this class.');
 else {
  const start=Date.parse(session.scheduled_start||session.start_time),end=Date.parse(session.scheduled_end||session.end_time);
  if(session.status==='cancelled'||!Number.isFinite(start)||!Number.isFinite(end)||end<start)reasons.push('Download valid session details.');
  else if(now<start)reasons.push('The downloaded session has not started yet.');
  else if(!attendanceWindow(session,now).available)reasons.push('This session closed for new scans at midnight Philippine time.');
  if(session.require_location){
   if(!input.gpsPermission)reasons.push('Allow precise location in app settings.');
   if(!input.gpsEnabled)reasons.push('Turn on device location services.');
   const coords=[session.latitude,session.longitude];
   if(coords.some(v=>v==null||v===''||!Number.isFinite(Number(v)))||Math.abs(Number(coords[0]))>90||Math.abs(Number(coords[1]))>180||!(Number(session.geofence_radius)>0))reasons.push('Download the venue and geofence rules.');
  }
 }
 if(!input.camera)reasons.push('Allow camera access using Scan attendance.');
 if(!input.model)reasons.push('The face model is not available on this device.');
 const end=session?Date.parse(session.scheduled_end||session.end_time):NaN;
 return {ready:reasons.length===0,reasons,sessionId:session?.id??null,classId:session?.class_id??null,afterSession:Number.isFinite(end)&&now>end};
}
