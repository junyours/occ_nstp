import {API_URL} from './api';
import {getCurrentUserId,getToken} from '../lib/token';

export type FaceRegistrationStatus='active'|'needs_review';
export type FaceReviewAction='approve'|'reenroll'|'archive';
export interface FaceRegistrationReview {
  student:{id:number;student_id:string;name:string};
  status:FaceRegistrationStatus;
  pipeline_version:string;
  version:number;
  poses_count:number;
  updated_at:string|null;
}
export interface FaceRegistrationPage {
  data:FaceRegistrationReview[];
  meta:{current_page:number;last_page:number;total:number};
}
export class FaceRegistrationReviewError extends Error {
  constructor(message:string,public status=0){super(message);this.name='FaceRegistrationReviewError';}
}
export function canApproveFaceRegistration(row:FaceRegistrationReview):boolean {
  return row.pipeline_version==='aligned-v3'&&row.poses_count===3;
}

async function faceReviewResponse(path:string,options:RequestInit={}) {
  const token=getToken(),owner=getCurrentUserId();
  if(!token||!owner)throw new FaceRegistrationReviewError('Sign in again to review face registrations.',401);
  const controller=new AbortController(),abort=()=>controller.abort();
  options.signal?.addEventListener('abort',abort,{once:true});
  if(options.signal?.aborted)controller.abort();
  const timeout=setTimeout(abort,15000);
  const sameAccount=()=>getToken()===token&&getCurrentUserId()===owner;
  try{
    let response:Response;
    try{
      response=await fetch(`${API_URL}${path}`,{...options,signal:controller.signal,cache:'no-store',headers:{Accept:'application/json',Authorization:`Bearer ${token}`,...options.headers}});
    }catch(error){
      if(options.signal?.aborted)throw error;
      throw new FaceRegistrationReviewError('Could not reach the server. Refresh the list before retrying; your last review may already have been saved.');
    }
    if(!sameAccount())throw new FaceRegistrationReviewError('Account changed. Reopen face registrations on the correct account.');
    let body:any;
    try{body=await response.json()}catch{throw new FaceRegistrationReviewError('The server returned an unreadable response. Refresh the list before retrying.');}
    if(!sameAccount())throw new FaceRegistrationReviewError('Account changed. Reopen face registrations on the correct account.');
    if(!response.ok){
      const details=Object.values(body.errors??{}).flat().join(' ');
      throw new FaceRegistrationReviewError(details||body.message||'Could not complete this face registration review.',response.status);
    }
    return body;
  }finally{
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort',abort);
  }
}

export async function listFaceRegistrations(status:'all'|FaceRegistrationStatus,search:string,page:number,signal?:AbortSignal):Promise<FaceRegistrationPage> {
  const params=new URLSearchParams({search:search.trim(),page:String(Math.max(1,Math.floor(page)))});
  if(status!=='all')params.set('status',status);
  const body=await faceReviewResponse(`/face-registrations?${params}`,{signal});
  if(!Array.isArray(body.data)||!body.meta||!Number.isInteger(body.meta.current_page)||!Number.isInteger(body.meta.last_page)||!Number.isInteger(body.meta.total))throw new FaceRegistrationReviewError('The registration list could not be read. Refresh the page and try again.');
  return body;
}

export async function reviewFaceRegistration(row:FaceRegistrationReview,action:FaceReviewAction,reason:string,identityConfirmed:boolean,signal?:AbortSignal) {
  if(!['approve','reenroll','archive'].includes(action))throw new FaceRegistrationReviewError('Choose a valid review action.');
  if(!Number.isInteger(row.student.id)||row.student.id<1||!Number.isInteger(row.version)||row.version<0)throw new FaceRegistrationReviewError('This registration has changed. Refresh the list and open it again.',409);
  if(reason.trim().length<3)throw new FaceRegistrationReviewError('Enter a review reason with at least three characters.');
  if(reason.trim().length>500)throw new FaceRegistrationReviewError('Keep the review reason within 500 characters.');
  if(!identityConfirmed)throw new FaceRegistrationReviewError('Confirm that you verified this student’s identity before saving the review.');
  if(action==='approve'&&!canApproveFaceRegistration(row))throw new FaceRegistrationReviewError('Older or incomplete face registrations cannot be approved. Require new scans after verifying the student.');
  return faceReviewResponse(`/face-registrations/${row.student.id}/review`,{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action,reason:reason.trim(),identity_confirmed:true,version:row.version})});
}
