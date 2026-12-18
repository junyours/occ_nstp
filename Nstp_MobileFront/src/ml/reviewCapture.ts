import {Images} from 'react-native-nitro-image';
import * as FileSystem from 'expo-file-system/legacy';
import type {FacePose} from '../types/face';

export const REVIEW_CAPTURE_SIZE=224;
export interface FaceReviewPhoto {uri:string;name:string;mimeType:'image/jpeg';width:number;height:number}
export type CaptureQuality='ready'|'dark'|'glare'|'blurry';

/** The same unfiltered pixels and thresholds used by the embedding quality gate. */
export function reviewCaptureQuality(rgb:Uint8Array):CaptureQuality {
  if(rgb.length!==112*112*3)return 'blurry';
  let sum=0,square=0,count=0;
  for(let i=0;i<rgb.length;i+=12){const value=.299*rgb[i]+.587*rgb[i+1]+.114*rgb[i+2];sum+=value;square+=value*value;count++;}
  const mean=sum/count;
  return mean<35?'dark':mean>225?'glare':square/count-mean*mean<100?'blurry':'ready';
}

/** Encode only after a pose is accepted; this is never a biometric reference cache. */
export async function writeReviewCapture(rgb:Uint8Array,pose:FacePose):Promise<FaceReviewPhoto> {
  if(rgb.length!==REVIEW_CAPTURE_SIZE*REVIEW_CAPTURE_SIZE*3)throw new Error('The review photo could not be captured. Retry this face pose.');
  const rgba=new Uint8Array(REVIEW_CAPTURE_SIZE*REVIEW_CAPTURE_SIZE*4);
  for(let pixel=0;pixel<REVIEW_CAPTURE_SIZE*REVIEW_CAPTURE_SIZE;pixel++){
    rgba[pixel*4]=rgb[pixel*3];rgba[pixel*4+1]=rgb[pixel*3+1];rgba[pixel*4+2]=rgb[pixel*3+2];rgba[pixel*4+3]=255;
  }
  const image=await Images.loadFromRawPixelDataAsync({buffer:rgba.buffer,width:REVIEW_CAPTURE_SIZE,height:REVIEW_CAPTURE_SIZE,pixelFormat:'RGBA'},false);
  try{
    const path=await image.saveToTemporaryFileAsync('jpg',90);
    const uri=path.startsWith('file://')?path:`file://${path}`;
    return {uri,name:`face-${pose}.jpg`,mimeType:'image/jpeg',width:REVIEW_CAPTURE_SIZE,height:REVIEW_CAPTURE_SIZE};
  }finally{image.dispose();}
}
export async function removeReviewCapture(photo:Pick<FaceReviewPhoto,'uri'>|null|undefined):Promise<void>{
  if(photo?.uri?.startsWith('file://'))await FileSystem.deleteAsync(photo.uri,{idempotent:true}).catch(()=>{});
}
