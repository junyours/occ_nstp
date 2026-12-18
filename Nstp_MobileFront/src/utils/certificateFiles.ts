import {api} from '../api/client';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
export function certificateVerificationUrl(number:string):string {
  const base=String(api.defaults.baseURL||'').replace(/\/+$/,'');
  if(!/^https?:\/\//i.test(base))throw new Error('The server address is missing. Please contact the NSTP office.');
  return `${base}/verify-certificate/${encodeURIComponent(number)}`;
}
export async function downloadCertificateFile(id:number,number:string):Promise<string>{
  const response=await api.get(`/student/certificates/${id}/download`,{responseType:'blob'});
  const blob=response.data as Blob;
  if(!blob||blob.size===0||typeof blob.size!=='number')throw new Error('The certificate file is empty. Please try again.');
  if(blob.type&& !/application\/pdf|application\/octet-stream/i.test(blob.type))throw new Error('The server did not return a PDF. Please sign in again and retry.');
  const payload=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>{const data=typeof reader.result==='string'?reader.result.split(',')[1]:'';data?resolve(data):reject(new Error('The certificate could not be read.'))};
    reader.onerror=()=>reject(new Error('The certificate could not be read.'));
    reader.onabort=()=>reject(new Error('Certificate download was cancelled.'));
    reader.readAsDataURL(blob);
  });
  if(!FileSystem.documentDirectory)throw new Error('Your phone storage is unavailable. Please try again.');
  const safe=number.replace(/[^a-zA-Z0-9_-]/g,'_')||`certificate-${id}`;
  const uri=FileSystem.documentDirectory+safe+'.pdf';
  await FileSystem.writeAsStringAsync(uri,payload,{encoding:FileSystem.EncodingType.Base64});
  if(await Sharing.isAvailableAsync())await Sharing.shareAsync(uri,{mimeType:'application/pdf'});
  return uri;
}
