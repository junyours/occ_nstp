import React,{useEffect,useRef,useState} from 'react';
import {View,Text,TouchableOpacity,AppState} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {useNetInfo} from '@react-native-community/netinfo';
import {useCameraPermission} from 'react-native-vision-camera';
import * as Location from 'expo-location';
import {useAuth} from '../../contexts/AuthContext';
import {api} from '../../api/client';
import {getModel} from '../../ml/faceEmbedding';
import {getAuthSnapshot} from '../../lib/offline/account';
import {loadTemplate,getCachedClassSession,getCachedSession,cacheClassSession,cacheActiveSession,subscribeFaceState} from '../../lib/offline/faceStore';
import {syncFaceData} from '../../lib/offline/faceSync';
import {assessReadiness} from '../../lib/offline/readiness';
import {readSessions,readPair,saveSessions} from '../../lib/offline/attendancePairs';
import {selectAttendanceSession} from '../../lib/offline/attendanceSessionSelection';

export default function OfflineReadiness({classId}:{classId?:number}){
 const {user}=useAuth();const network=useNetInfo(),camera=useCameraPermission();const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');const lock=useRef(false);
 const online=network.isConnected===true&&network.isInternetReachable!==false;
 const q=useQuery({queryKey:['offline-readiness',user?.id,classId,camera.hasPermission],enabled:!!user?.id,networkMode:'always',refetchInterval:30000,queryFn:async()=>{
  const [template,cached,permission,gpsEnabled,model,saved]=await Promise.all([loadTemplate(user!.id),classId?getCachedClassSession(classId):getCachedSession(),Location.getForegroundPermissionsAsync(),Location.hasServicesEnabledAsync(),getModel().then(()=>true,()=>false),readSessions(user!.id)]);
  const sessions=await Promise.all(saved.map(async(s:any)=>({...s,local:await readPair(user!.id,s.id)})));
  const session=selectAttendanceSession(sessions,classId)??cached;
  return assessReadiness({now:Date.now(),template,session,classId,camera:camera.hasPermission,gpsPermission:permission.granted,gpsEnabled,model});
 }});
 async function prepare(){if(lock.current||!user?.id)return;lock.current=true;setBusy(true);setNotice('');try{
  const auth=await getAuthSnapshot();if(!auth||auth.userId!==String(user.id))return;
  const report=await syncFaceData(user.id);
  if(report.registrationRejected){setNotice(report.registrationRejected);return;}
  if(report.readiness&&!report.readiness.ready){setNotice(report.readiness.message);return;}
  if(!report.ok){setNotice('Offline setup could not be confirmed. Check the saved setup below and refresh online.');return;}
  // Broadcast discovery is for time-in only; ended sessions still allow time-out.
  const response=await api.get('/student/attendance/records',{headers:{Authorization:`Bearer ${auth.token}`}});
  const currentBeforeSave=await getAuthSnapshot();if(!currentBeforeSave||currentBeforeSave.token!==auth.token||currentBeforeSave.userId!==auth.userId)return;
  if(!Array.isArray(response.data?.data))throw new Error('Invalid attendance session response');
  const saved=await saveSessions(user.id,response.data.data);
  const sessions=await Promise.all(saved.map(async(s:any)=>({...s,local:await readPair(user.id,s.id)})));
  const ids=classId?[classId]:[...new Set<number>(sessions.map((s:any)=>Number(s.class_id)))];
  let found=false;
  for(const id of ids){
   const session=selectAttendanceSession(sessions,id);if(!session)continue;
   const current=await getAuthSnapshot();if(!current||current.token!==auth.token||current.userId!==auth.userId)return;
   if(Number(session?.class_id)!==Number(id))continue;
   await cacheClassSession(id,session,auth.userId);if(!found)await cacheActiveSession(session,auth.userId);found=true;
  }
  const current=await getAuthSnapshot();if(!current||current.token!==auth.token||current.userId!==auth.userId)return;
  setNotice(found?'Attendance sessions downloaded. Check that setup says Ready before disconnecting.':'Face is saved. No open attendance session is available to download yet.');
 }catch{setNotice('Could not refresh. Check your connection; saved data is checked below.')}finally{lock.current=false;setBusy(false);void q.refetch()}}
 const prepareRef=useRef(prepare);prepareRef.current=prepare;
 useEffect(()=>{if(online&&user?.id)void prepareRef.current()},[online,user?.id,classId]);
 useEffect(()=>subscribeFaceState(()=>{void q.refetch()}),[user?.id,classId]);
 useEffect(()=>{const sub=AppState.addEventListener('change',state=>{if(state==='active'){void q.refetch();if(online)void prepareRef.current()}});return()=>sub.remove()},[online,user?.id,classId]);
 const ready=q.data?.ready;
 return <View style={{padding:16,margin:16,borderRadius:12,backgroundColor:ready?'#e3f5eb':'#fff4d6',gap:8}} accessibilityLiveRegion="polite">
  <Text style={{fontWeight:'700',color:'#192c4c'}}>{q.isLoading?'Checking offline readiness…':ready?'Ready for offline attendance':'Offline setup needs attention'}</Text>
  {q.error&&<Text style={{color:'#192c4c'}}>Could not read saved setup. Refresh and retry.</Text>}
  {q.data?.reasons.map(reason=><Text key={reason} style={{color:'#192c4c'}}>• {reason}</Text>)}
  {ready&&<Text style={{color:'#192c4c'}}>Session #{q.data?.sessionId} · Class #{q.data?.classId}. {q.data?.afterSession?'Saved session is after its end time; attendance needs faculty approval.':'Face and session data are saved on this phone.'} Live face and fresh GPS are still checked when you scan.</Text>}
  <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>{if(online)void prepare();else void q.refetch()}} style={{paddingVertical:10}}><Text style={{fontWeight:'600',color:'#192c4c'}}>{busy?'Refreshing…':online?'Refresh offline setup':'Check saved setup'}</Text></TouchableOpacity>
  {!!notice&&<Text style={{color:'#192c4c'}}>{notice}</Text>}
 </View>;
}
