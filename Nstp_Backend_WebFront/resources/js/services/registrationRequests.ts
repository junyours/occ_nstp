import {API_URL} from './api';
import {getCurrentUserId,getToken} from '../lib/token';
export type RegistrationRequestStatus='pending'|'approved'|'changes_requested'|'rejected';
export type RegistrationMethod='student_id'|'valid_id'|'faculty_attestation';
export type RegistrationDecision='approved'|'changes_requested'|'rejected';
export type RegistrationMedia='document'|'front'|'left'|'right';
export interface RegistrationRequest {
 id:number;version:number;status:RegistrationRequestStatus;method:RegistrationMethod;
 note?:string|null;review_notes?:string|null;submitted_at?:string|null;reviewed_at?:string|null;
 has_document:boolean;face_poses:string[];can_approve_in_person:boolean;
 student:{id:number;student_id:string;full_name:string;course?:string|null;section?:string|null};
}
export interface RegistrationRequestsPage {data:RegistrationRequest[];meta:{current_page:number;last_page:number;total:number}}
export class RegistrationRequestError extends Error {constructor(message:string,public status=0){super(message);this.name='RegistrationRequestError';}}
export const registrationMethodLabel=(method:RegistrationMethod)=>({student_id:'School ID',valid_id:'Other valid ID',faculty_attestation:'No ID · in-person verification'}[method]);
export const registrationStatusLabel=(status:RegistrationRequestStatus)=>({pending:'Pending approval',approved:'Approved',changes_requested:'Changes requested',rejected:'Rejected'}[status]);
export function registrationHasCompleteEvidence(row:RegistrationRequest):boolean{return ['front','left','right'].every(p=>row.face_poses.includes(p))&&(row.method==='faculty_attestation'||row.has_document);}
function validRow(row:any):row is RegistrationRequest {
 return !!row&&Number.isInteger(row.id)&&row.id>0&&Number.isInteger(row.version)&&row.version>=1&&
 ['pending','approved','changes_requested','rejected'].includes(row.status)&&['student_id','valid_id','faculty_attestation'].includes(row.method)&&
 typeof row.has_document==='boolean'&&Array.isArray(row.face_poses)&&row.face_poses.every((p:unknown)=>['front','left','right'].includes(String(p)))&&
 typeof row.can_approve_in_person==='boolean'&&Number.isInteger(row.student?.id)&&row.student.id>0&&typeof row.student.student_id==='string'&&typeof row.student.full_name==='string';
}
async function request(path:string,options:RequestInit={},media?:RegistrationMedia):Promise<any>{
 const token=getToken(),owner=getCurrentUserId();if(!token||!owner)throw new RegistrationRequestError('Sign in again to review registration requests.',401);
 const same=()=>getToken()===token&&getCurrentUserId()===owner,controller=new AbortController(),abort=()=>controller.abort();
 options.signal?.addEventListener('abort',abort,{once:true});if(options.signal?.aborted)controller.abort();const timer=setTimeout(abort,20000);
 try{
  let response:Response;try{response=await fetch(`${API_URL}${path}`,{...options,signal:controller.signal,cache:'no-store',headers:{Accept:media?'image/jpeg, image/png, application/pdf':'application/json',Authorization:`Bearer ${token}`,...options.headers}});}
  catch(error){if(options.signal?.aborted)throw error;throw new RegistrationRequestError('Could not reach the registration service. Refresh before retrying; a previous review may already have been saved.');}
  if(!same())throw new RegistrationRequestError('Account changed. Reopen registration requests on the correct account.');
  if(!response.ok){const body=await response.json().catch(()=>({}));if(!same())throw new RegistrationRequestError('Account changed. Reopen registration requests on the correct account.');throw new RegistrationRequestError(Object.values(body.errors??{}).flat().join(' ')||body.message||'Could not complete this registration request.',response.status);}
  if(media){const blob=await response.blob();if(!same())throw new RegistrationRequestError('Account changed. Reopen registration requests on the correct account.');const type=blob.type.split(';')[0],allowed=media==='document'?['image/jpeg','image/png','application/pdf']:['image/jpeg','image/png'];if(!allowed.includes(type))throw new RegistrationRequestError('The submitted file cannot be previewed. Ask the student to submit a supported image.');return blob;}
  let body:any;try{body=await response.json()}catch{throw new RegistrationRequestError('The registration response could not be read. Refresh and try again.');}if(!same())throw new RegistrationRequestError('Account changed. Reopen registration requests on the correct account.');return body;
 }finally{clearTimeout(timer);options.signal?.removeEventListener('abort',abort);}
}
export async function listRegistrationRequests(status:'all'|RegistrationRequestStatus,search:string,page:number,signal?:AbortSignal):Promise<RegistrationRequestsPage>{
 const params=new URLSearchParams({search:search.trim(),page:String(Math.max(1,Math.floor(page))),per_page:'20'});if(status!=='all')params.set('status',status);
 const body=await request(`/registration-requests?${params}`,{signal});if(!Array.isArray(body.data)||!body.data.every(validRow)||!body.meta||![body.meta.current_page,body.meta.last_page,body.meta.total].every(Number.isInteger))throw new RegistrationRequestError('The registration list could not be read. Refresh and try again.');return body;
}
export async function registrationRequestMedia(id:number,kind:RegistrationMedia,signal?:AbortSignal):Promise<Blob>{if(!Number.isInteger(id)||id<1||!['document','front','left','right'].includes(kind))throw new RegistrationRequestError('Choose a valid registration preview.');return request(`/registration-requests/${id}/media/${kind}`,{signal},kind);}
export async function reviewRegistrationRequest(row:RegistrationRequest,decision:RegistrationDecision,reason:string,identityConfirmed:boolean,inPersonConfirmed:boolean,signal?:AbortSignal){
 if(!validRow(row)||row.status!=='pending')throw new RegistrationRequestError('This request changed or was already reviewed. Refresh before deciding.',409);
 if(!['approved','changes_requested','rejected'].includes(decision))throw new RegistrationRequestError('Choose a valid review decision.');
 if(reason.trim().length<3||reason.trim().length>500)throw new RegistrationRequestError('Enter a review note between 3 and 500 characters.');
 if(decision==='approved'){if(!registrationHasCompleteEvidence(row))throw new RegistrationRequestError('A complete ID/verification option and three face captures are required for approval.');if(!identityConfirmed)throw new RegistrationRequestError('Confirm that the submitted face belongs to this student.');if(row.method==='faculty_attestation'&&(!row.can_approve_in_person||!inPersonConfirmed))throw new RegistrationRequestError('The assigned instructor must verify this student in person before approval.');}
 return request(`/registration-requests/${row.id}/review`,{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({version:row.version,decision,reason:reason.trim(),identity_confirmed:identityConfirmed,in_person_confirmed:inPersonConfirmed})});
}
