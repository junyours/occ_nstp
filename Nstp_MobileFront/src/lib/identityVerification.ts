export type IdentityMethod = 'student_id' | 'valid_id' | 'faculty_attestation';
export type IdentityStatus = 'not_requested' | 'pending' | 'approved' | 'rejected';
export interface IdentityVerification {
  id: number | null;
  status: IdentityStatus;
  method: IdentityMethod | null;
  version?: number;
  review_notes?: string | null;
  submitted_at?: string | null;
  reviewed_at?: string | null;
  cached?: boolean;
  note?: string | null;
}
export interface IdentityFile { uri:string; name:string; mimeType?:string; size?:number }
export const MAX_ID_FILE_BYTES = 5 * 1024 * 1024;
export const ID_FILE_TYPES = ['image/jpeg','image/png','application/pdf'];
export function identityFileMime(file:IdentityFile):string|undefined {
  if(ID_FILE_TYPES.includes(file.mimeType||''))return file.mimeType;
  if(file.mimeType&&file.mimeType!=='application/octet-stream')return undefined;
  return /\.jpe?g$/i.test(file.name)?'image/jpeg':/\.png$/i.test(file.name)?'image/png':/\.pdf$/i.test(file.name)?'application/pdf':undefined;
}
export function validateIdentitySubmission(method:IdentityMethod,file:IdentityFile|null,note:string):string|null {
  if(!['student_id','valid_id','faculty_attestation'].includes(method))return 'Choose how your faculty should verify your identity.';
  if(note.trim().length>500)return 'Keep your note within 500 characters.';
  if(method==='faculty_attestation')return null;
  if(!file)return 'Choose a clear photo or PDF of your ID.';
  if(!file.uri||!file.name)return 'Choose the ID file again.';
  if(!identityFileMime(file))return 'Choose a JPG, PNG or PDF file.';
  if(file.size!=null&&(!Number.isFinite(file.size)||file.size<=0||file.size>MAX_ID_FILE_BYTES))return 'Choose a file no larger than 5 MB.';
  return null;
}
export function identityCanCapture(value:IdentityVerification|null):boolean{return value?.status==='approved';}
export function identityErrorMessage(error:any):string {
  if(error?.code==='ACCOUNT_CHANGED')return 'Your account changed. Open this screen again on the correct account.';
  const data=error?.response?.data,status=error?.response?.status;
  if(status===404||status===405)return 'Identity approval is not available on the server yet. Ask the NSTP office to deploy the update.';
  if(status===413)return 'That file is too large. Choose an ID photo or PDF no larger than 5 MB.';
  if(status===422){const field=Object.values(data?.errors||{}).flat().find(value=>typeof value==='string');return typeof field==='string'?field:data?.message||'Check your ID file and the selected verification method.';}
  if(status===401)return 'Sign in again before requesting identity approval.';
  if(status===429)return 'Please wait a moment before trying again.';
  if(status>=500)return 'The identity service is temporarily unavailable. Your face has not been changed.';
  return data?.message||error?.message||'Could not connect. Go online and refresh your identity status.';
}
