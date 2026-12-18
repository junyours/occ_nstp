import * as SecureStore from 'expo-secure-store';
import NetInfo from '@react-native-community/netinfo';
import {api} from './client';
import {getAuthSnapshot} from '../lib/offline/account';
import {identityFileMime,validateIdentitySubmission,type IdentityVerification,type IdentityMethod,type IdentityFile} from '../lib/identityVerification';
export type {IdentityVerification,IdentityMethod,IdentityFile} from '../lib/identityVerification';
const key=(userId:string|number)=>`identity_approval_${String(userId).replace(/[^A-Za-z0-9._-]/g,'_')}`;
const MAX_APPROVAL_CACHE_MS=7*86400000;
const changed=()=>Object.assign(new Error('Your account changed. Please retry on the correct account.'),{code:'ACCOUNT_CHANGED'});
async function authFor(userId:string|number){const auth=await getAuthSnapshot();if(!auth||auth.userId!==String(userId))throw changed();return auth;}
async function same(auth:{userId:string;token:string}){const current=await getAuthSnapshot();if(current?.userId!==auth.userId||current.token!==auth.token)throw changed();}
function parseIdentity(data:any):IdentityVerification {
 if(!data||!['not_requested','pending','approved','rejected'].includes(data.status)||(data.status==='approved'&&(!Number.isFinite(Number(data.id))||Number(data.id)<=0||!['student_id','valid_id','faculty_attestation'].includes(data.method))))throw Object.assign(new Error('The identity service returned an invalid status. Refresh and try again.'),{code:'IDENTITY_STATUS_INVALID'});
 return {id:data.id??null,status:data.status,method:['student_id','valid_id','faculty_attestation'].includes(data.method)?data.method:null,version:data.version,note:data.note??null,review_notes:data.review_notes??null,submitted_at:data.submitted_at??null,reviewed_at:data.reviewed_at??null};
}
async function saveCache(userId:string|number,value:IdentityVerification){await SecureStore.setItemAsync(key(userId),JSON.stringify({userId:String(userId),checkedAt:Date.now(),data:value}));}
export async function clearIdentityVerificationCache(userId:string|number){await SecureStore.deleteItemAsync(key(userId));}
export async function cachedIdentityVerification(userId:string|number):Promise<IdentityVerification|null>{
 const auth=await authFor(userId);
 try{const raw=await SecureStore.getItemAsync(key(userId));await same(auth);if(raw){const cached=JSON.parse(raw),age=Date.now()-cached.checkedAt;if(cached.userId===String(userId)&&Number.isFinite(age)&&age>=0&&age<=MAX_APPROVAL_CACHE_MS)return {...parseIdentity(cached.data),cached:true};}}catch(error:any){if(error?.code==='ACCOUNT_CHANGED')throw error;}
 return null;
}
export async function getIdentityVerification(userId:string|number):Promise<IdentityVerification>{
 const auth=await authFor(userId);let failure:any;
 try {
  const net=await NetInfo.fetch();
  if(net.isConnected&&net.isInternetReachable!==false){const res=await api.get('/student/identity-verification',{timeout:6000,headers:{Authorization:`Bearer ${auth.token}`}});await same(auth);const value=parseIdentity(res.data?.data);await saveCache(userId,value);return value;}
 }catch(error:any){if(error?.response||['ACCOUNT_CHANGED','IDENTITY_STATUS_INVALID'].includes(error?.code))throw error;failure=error;}
 await same(auth);
 const cached=await cachedIdentityVerification(userId);if(cached)return cached;
 throw failure||new Error('Go online to check your identity approval before starting face registration.');
}
export async function requestIdentityVerification(userId:string|number,method:IdentityMethod,file:IdentityFile|null,note:string):Promise<IdentityVerification>{
 const validation=validateIdentitySubmission(method,file,note);if(validation)throw new Error(validation);
 const auth=await authFor(userId),net=await NetInfo.fetch();if(!net.isConnected||net.isInternetReachable===false)throw new Error('Connect to the internet to send your identity request. It has not been uploaded.');
 const body=new FormData();body.append('method',method);if(note.trim())body.append('note',note.trim());
 if(method!=='faculty_attestation'&&file)body.append('document',{uri:file.uri,name:file.name,type:identityFileMime(file)} as any);
 const res=await api.post('/student/identity-verification',body,{timeout:20000,headers:{Authorization:`Bearer ${auth.token}`,'Content-Type':'multipart/form-data'}});
 await same(auth);const value=parseIdentity(res.data?.data);await saveCache(userId,value);return value;
}
