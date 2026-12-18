import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system/legacy';
import {api} from './client';
import {getAuthSnapshot} from '../lib/offline/account';
import {isOnline} from '../lib/offline/faceSync';
import {FACE_PIPELINE_VERSION} from '../ml/facePipeline';
import {MAX_ID_FILE_BYTES} from '../lib/identityVerification';
import {parseRegistrationRequest,validateCombinedRegistration,registrationDocumentMime,REGISTRATION_POSES,MAX_REGISTRATION_PHOTO_BYTES,type CombinedRegistrationInput,type RegistrationRequest} from '../lib/registrationRequest';
export type {CombinedRegistrationInput,RegistrationPhoto,RegistrationPhotos,RegistrationRequest} from '../lib/registrationRequest';
const cacheKey=(owner:string|number)=>`registration_request_${String(owner).replace(/[^A-Za-z0-9._-]/g,'_')}`;
const changed=()=>Object.assign(new Error('Account changed. Open registration again.'),{code:'ACCOUNT_CHANGED'});
async function authFor(owner:string|number){const auth=await getAuthSnapshot();if(!auth||auth.userId!==String(owner))throw changed();return auth;}
async function same(auth:{userId:string;token:string}){const current=await getAuthSnapshot();if(current?.userId!==auth.userId||current.token!==auth.token)throw changed();}
async function storeStatus(owner:string|number,value:RegistrationRequest){await SecureStore.setItemAsync(cacheKey(owner),JSON.stringify({owner:String(owner),checkedAt:Date.now(),data:value}));}

/** Status metadata is never a biometric reference or permission to cache a template. */
export async function getRegistrationRequest(owner:string|number,{fresh=false}:{fresh?:boolean}={}):Promise<RegistrationRequest>{
  const auth=await authFor(owner);let failure:any;
  if(await isOnline()){
    try{const response=await api.get('/student/registration-request',{timeout:8000,headers:{Authorization:`Bearer ${auth.token}`,'Cache-Control':'no-cache'}});
      await same(auth);const value=parseRegistrationRequest(response.data?.data);await storeStatus(owner,value).catch(()=>{});await same(auth);return value;
    }catch(error:any){if(error?.response||['ACCOUNT_CHANGED','REGISTRATION_STATUS_INVALID'].includes(error?.code))throw error;failure=error;}
  }
  await same(auth);
  if(!fresh){try{const raw=await SecureStore.getItemAsync(cacheKey(owner));await same(auth);if(raw){const stored=JSON.parse(raw),age=Date.now()-stored.checkedAt;if(stored.owner===String(owner)&&Number.isFinite(age)&&age>=0&&age<=7*86400000)return {...parseRegistrationRequest(stored.data),cached:true};}}catch(error:any){if(error?.code==='ACCOUNT_CHANGED')throw error;}}
  throw failure||new Error('Connect to the internet to check your registration request.');
}
const submissions=new Set<string>();
/** One direct upload: private media is never written to the generic offline outbox. */
export async function submitRegistrationRequest(owner:string|number,input:CombinedRegistrationInput,signal?:AbortSignal):Promise<RegistrationRequest>{
  const validation=validateCombinedRegistration(input);if(validation)throw new Error(validation);
  const auth=await authFor(owner),key=JSON.stringify([auth.userId,auth.token]);
  if(submissions.has(key))throw Object.assign(new Error('Your registration is already being submitted. Wait for it to finish.'),{code:'REGISTRATION_SUBMISSION_IN_PROGRESS'});
  submissions.add(key);
  try{
    if(!(await isOnline()))throw new Error('Connect to the internet to submit the ID and face scans together. Your scans remain on this screen.');
    if(input.method!=='faculty_attestation'&&input.document){const info=await FileSystem.getInfoAsync(input.document.uri);if(!info.exists||info.isDirectory||info.size<=0||info.size>MAX_ID_FILE_BYTES)throw new Error('The selected ID is unavailable or larger than 5 MB. Choose the ID file again.');}
    for(const pose of REGISTRATION_POSES){const photo=input.photos[pose];const info=await FileSystem.getInfoAsync(photo.uri);if(!info.exists||info.isDirectory||info.size<=0||info.size>MAX_REGISTRATION_PHOTO_BYTES)throw new Error(`The ${pose} review photo is unavailable or too large. Retake the scan.`);}
    await same(auth);if(signal?.aborted)throw Object.assign(new Error('Registration submission cancelled.'),{code:'ERR_CANCELED'});
    const body=new FormData();body.append('method',input.method);body.append('note',input.note.trim());body.append('version',String(input.version));body.append('pipeline_version',FACE_PIPELINE_VERSION);
    body.append('embeddings',JSON.stringify(Object.fromEntries(REGISTRATION_POSES.map(p=>[p,Array.from(input.embeddings[p])]))));
    if(input.method!=='faculty_attestation'&&input.document)body.append('document',{uri:input.document.uri,name:input.document.name,type:registrationDocumentMime(input)} as any);
    for(const pose of REGISTRATION_POSES){const photo=input.photos[pose];body.append(`face_${pose}`,{uri:photo.uri,name:photo.name,type:photo.mimeType} as any);}
    const response=await api.post('/student/registration-request',body,{timeout:30000,signal,headers:{Authorization:`Bearer ${auth.token}`,'Content-Type':'multipart/form-data'}});
    await same(auth);const value=parseRegistrationRequest(response.data?.data);
    if(value.status!=='pending')throw new Error('The service did not confirm a pending registration request. Refresh the request before retrying.');
    // A metadata cache failure must not turn an acknowledged submission into a retry.
    await storeStatus(owner,value).catch(()=>{});await same(auth);return value;
  }finally{submissions.delete(key);}
}
