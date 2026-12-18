import React,{useEffect,useState} from 'react';
import {View,Text,TouchableOpacity} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {api} from '../../api/client';
import {useAuth} from '../../contexts/AuthContext';
import AttendanceScanModal from '../../screens/student/AttendanceScanModal';
import {readPair,readSessions,saveSessions,pairState,phtTime,type AttendanceEvent} from '../../lib/offline/attendancePairs';
import {cacheClassSession,subscribeFaceState} from '../../lib/offline/faceStore';
import {getAuthSnapshot} from '../../lib/offline/account';
import {isOnline,isNetworkError} from '../../lib/offline/faceSync';
import {selectAttendanceSession} from '../../lib/offline/attendanceSessionSelection';
export default function StudentAttendanceRecords({classId}:{classId?:number}={}){
 const {user}=useAuth();const [scan,setScan]=useState<{session:any;event:AttendanceEvent}|null>(null);const [,setTick]=useState(0);
 const q=useQuery({queryKey:['student-attendance-records',user?.id],enabled:!!user?.id,networkMode:'always',refetchInterval:30000,queryFn:async()=>{
  let sessions:any[]=await readSessions(user!.id);
  if(await isOnline())try{
   const auth=await getAuthSnapshot();if(!auth||auth.userId!==String(user!.id))throw new Error('Account changed');
   const fresh=(await api.get('/student/attendance/records',{headers:{Authorization:`Bearer ${auth.token}`}})).data.data;const current=await getAuthSnapshot();if(current?.token!==auth.token||current?.userId!==auth.userId)throw new Error('Account changed');
   sessions=await saveSessions(user!.id,fresh);
   const paired=await Promise.all(sessions.map(async(s:any)=>({...s,local:await readPair(user!.id,s.id)})));
   for(const id of new Set<number>(paired.map((s:any)=>Number(s.class_id)))){const selected=selectAttendanceSession(paired,id);if(selected)await cacheClassSession(id,selected,auth.userId);}
  }catch(error:any){if(error?.message==='Account changed')throw error;if(!isNetworkError(error)&&error?.response?.status<500&&error?.response?.status!==429)throw error}
  return Promise.all(sessions.map(async s=>({...s,local:await readPair(user!.id,s.id)})));
 }});
 useEffect(()=>{setScan(null)},[user?.id]);
 useEffect(()=>subscribeFaceState(()=>{void q.refetch()}),[user?.id]);
 useEffect(()=>{const timer=setInterval(()=>setTick(v=>v+1),1000);return()=>clearInterval(timer)},[]);
 const sessions=q.data?.filter((s:any)=>!classId||s.class_id===classId)??[];
 return <View style={{padding:16,margin:16,backgroundColor:'white',borderRadius:14,gap:12}}><Text style={{fontSize:18,fontWeight:'700',color:'#192c4c'}}>Time-in / time-out</Text><Text>Philippine time · Offline scans keep their original capture time.</Text>{q.isLoading&&<Text>Loading downloaded sessions…</Text>}{q.error&&<TouchableOpacity accessibilityRole="button" onPress={()=>q.refetch()}><Text>Could not load. Tap to retry.</Text></TouchableOpacity>}{sessions.map((s:any)=>{const state=pairState(s,s.local,Date.now());return <View key={s.id} style={{padding:12,backgroundColor:'#f1f5f9',borderRadius:8,gap:6}}><Text style={{fontWeight:'600'}}>{s.class?.name} · Session #{s.id}</Text><Text>Time-in starts: {phtTime(s.scheduled_start||s.start_time)}</Text><Text>Time-out opens: {phtTime(s.scheduled_end||s.end_time)}</Text><Text>In: {phtTime(state.timeIn)}</Text><Text>Out: {phtTime(state.timeOut)}</Text><Text>{state.pending?'Saved on this phone · pending sync':state.rejected?'Submission rejected · ask faculty to review':state.timeOut?`Review: ${state.review}`:state.timeIn?'Waiting for time-out':'Ready for time-in'}</Text>{state.canIn&&<TouchableOpacity accessibilityRole="button" style={{padding:12,backgroundColor:'#192c4c',borderRadius:8}} onPress={()=>setScan({session:s,event:'time_in'})}><Text style={{color:'white'}}>Scan time-in</Text></TouchableOpacity>}{state.timeIn&&!state.timeOut&&<TouchableOpacity accessibilityRole="button" disabled={!state.canOut} onPress={()=>setScan({session:s,event:'time_out'})} accessibilityState={{disabled:!state.canOut}} style={{padding:12,borderRadius:8,backgroundColor:state.canOut?'#192c4c':'#e2e8f0'}}><Text style={{color:state.canOut?'white':'#475569',fontWeight:'600'}}>{state.cancelled?'Session cancelled':state.expired?'Session inactive':state.canOut?'Scan time-out (online or offline)':`Time-out locked until ${phtTime(s.scheduled_end||s.end_time)}`}</Text></TouchableOpacity>}</View>})}{sessions.length===0&&<Text>No downloaded sessions. Open this page online after faculty creates a session.</Text>}<AttendanceScanModal visible={!!scan} sessionData={scan?.session} eventType={scan?.event} onSuccess={()=>{setScan(null);void q.refetch()}} onClose={()=>setScan(null)}/></View>;
}
