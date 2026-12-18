import {type FacePose,type PoseEmbeddings} from '../types/face';
import {identityFileMime,validateIdentitySubmission,type IdentityFile,type IdentityMethod} from './identityVerification';

export type RegistrationRequestStatus='not_requested'|'pending'|'approved'|'changes_requested'|'rejected';
export interface RegistrationRequest {
  id:number|null;status:RegistrationRequestStatus;method:IdentityMethod|null;version:number;
  has_document:boolean;face_poses:FacePose[];note?:string|null;review_notes?:string|null;
  submitted_at?:string|null;reviewed_at?:string|null;cached?:boolean;
  template_ready?:boolean;needs_reenrollment?:boolean;
  reviewer?:{id:number;name:string}|null;
}
export interface RegistrationPhoto {uri:string;name:string;mimeType:'image/jpeg'|'image/png';width?:number;height?:number;size?:number}
export type RegistrationPhotos=Record<FacePose,RegistrationPhoto>;
export interface CombinedRegistrationInput {method:IdentityMethod;document:IdentityFile|null;note:string;version:number;embeddings:PoseEmbeddings;photos:RegistrationPhotos}
export const MAX_REGISTRATION_PHOTO_BYTES=2*1024*1024;
export const REGISTRATION_POSES:FacePose[]=['front','left','right'];
export function parseRegistrationRequest(data:any):RegistrationRequest {
  const statuses:RegistrationRequestStatus[]=['not_requested','pending','approved','changes_requested','rejected'];
  const validId=data?.status==='not_requested'?data.id==null:Number.isInteger(data?.id)&&data.id>0;
  if(!data||!statuses.includes(data.status)||!validId||!Number.isInteger(data.version??0)||(data.version??0)<0)
    throw Object.assign(new Error('The registration service returned an invalid status. Refresh and try again.'),{code:'REGISTRATION_STATUS_INVALID'});
  return {id:data.id??null,status:data.status,method:['student_id','valid_id','faculty_attestation'].includes(data.method)?data.method:null,
    version:data.version??0,has_document:data.has_document===true,face_poses:REGISTRATION_POSES.filter(p=>Array.isArray(data.face_poses)&&data.face_poses.includes(p)),
    note:typeof data.note==='string'?data.note:null,review_notes:typeof data.review_notes==='string'?data.review_notes:null,
    submitted_at:data.submitted_at??null,reviewed_at:data.reviewed_at??null,reviewer:data.reviewer??null,
    template_ready:data.template_ready===true,needs_reenrollment:data.needs_reenrollment===true};
}
export function validateCombinedRegistration(input:CombinedRegistrationInput):string|null {
  const identity=validateIdentitySubmission(input.method,input.document,input.note);if(identity)return identity;
  if(!Number.isInteger(input.version)||input.version<0)return 'Refresh your registration request before submitting.';
  for(const pose of REGISTRATION_POSES){
    const vector=input.embeddings?.[pose];
    if(!vector||vector.length!==192||Array.from(vector).some(n=>!Number.isFinite(n))||Math.hypot(...vector)<1e-6)return `Capture a valid ${pose} face scan again.`;
    const photo=input.photos?.[pose];
    if(!photo?.uri||!photo.name||!['image/jpeg','image/png'].includes(photo.mimeType))return `Capture the ${pose} review photo again.`;
    if(photo.size!=null&&(!Number.isFinite(photo.size)||photo.size<=0||photo.size>MAX_REGISTRATION_PHOTO_BYTES))return `The ${pose} face photo must be no larger than 2 MB. Retake that scan.`;
  }
  return null;
}
export function registrationDocumentMime(input:CombinedRegistrationInput):string|undefined{return input.document?identityFileMime(input.document):undefined;}
export function registrationRequestError(error:any):string {
  const status=error?.response?.status,data=error?.response?.data;
  if(error?.code==='ACCOUNT_CHANGED'||data?.code==='ACCOUNT_CHANGED')return 'Your account changed. Open registration again on the correct account.';
  if(status===404||status===405)return 'Combined registration is not available on this server yet. Ask the NSTP office to deploy the update.';
  if(status===413)return 'The ID or face photos are too large. Choose an ID up to 5 MB and retake the face photos.';
  if(status===422){const field=Object.values(data?.errors||{}).flat().find(v=>typeof v==='string');return typeof field==='string'?field:data?.message||'Check your ID and complete all three face captures.';}
  if(status===401)return 'Sign in again before submitting your registration.';
  if(status===409)return data?.message||'This request was changed or is already registered. Refresh the request before submitting again.';
  if(status===429)return 'Please wait a moment before submitting again. Your scans remain on this screen.';
  if(error?.code==='ECONNABORTED'||error?.code==='ERR_CANCELED')return 'Server confirmation did not finish. Refresh the request status, then retry if it was not submitted.';
  if(status>=500)return 'The registration service is temporarily unavailable. Your scans remain on this screen for retry.';
  return data?.message||error?.message||'Connect online to send the request. Your scans have not been approved.';
}
