import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,AppState,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import {getIdentityVerification,requestIdentityVerification,type IdentityVerification,type IdentityMethod,type IdentityFile} from '../api/identity';
import {identityErrorMessage,validateIdentitySubmission,ID_FILE_TYPES} from '../lib/identityVerification';

const options:{value:IdentityMethod;label:string;detail:string}[]=[
 {value:'student_id',label:'I have a student ID',detail:'Send a clear photo or PDF for your assigned faculty to review.'},
 {value:'valid_id',label:'I have another valid ID',detail:'Your faculty will compare the name and photo with your student record.'},
 {value:'faculty_attestation',label:'I do not have an ID',detail:'Ask your assigned instructor to verify you in person and approve this request.'},
];
export default function IdentityVerificationGate({userId,onApproved,onBack}:{userId:string|number;onApproved:(value:IdentityVerification)=>void;onBack:()=>void}){
 const owner=String(userId),ownerRef=useRef(owner);ownerRef.current=owner;
 const approvedRef=useRef(onApproved);approvedRef.current=onApproved;
 const [record,setRecord]=useState<IdentityVerification|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [method,setMethod]=useState<IdentityMethod>('student_id'),[file,setFile]=useState<IdentityFile|null>(null),[note,setNote]=useState(''),[editing,setEditing]=useState(false);
 const mounted=useRef(true),lock=useRef<string|null>(null);
 const apply=useCallback((value:IdentityVerification)=>{setRecord(value);setEditing(false);if(value.status==='approved')approvedRef.current(value);},[]);
 const refresh=useCallback(async()=>{
  if(lock.current===owner)return;lock.current=owner;setLoading(true);setError('');
  try{const value=await getIdentityVerification(owner);if(mounted.current&&ownerRef.current===owner)apply(value);}
  catch(err){if(mounted.current&&ownerRef.current===owner)setError(identityErrorMessage(err));}
  finally{if(lock.current===owner)lock.current=null;if(mounted.current&&ownerRef.current===owner)setLoading(false);}
 },[owner,apply]);
 useEffect(()=>{mounted.current=true;lock.current=null;setBusy(false);setLoading(true);setRecord(null);setFile(null);setNote('');setEditing(false);void refresh();return()=>{mounted.current=false;};},[owner,refresh]);
 useEffect(()=>{const sub=AppState.addEventListener('change',state=>{if(state==='active'&&!busy)void refresh();});return()=>sub.remove();},[refresh,busy]);
 useEffect(()=>{if(record?.status!=='pending'||editing)return;const timer=setInterval(()=>{void refresh();},15000);return()=>clearInterval(timer);},[record?.status,editing,refresh]);
 async function pick(){
  try{const result=await DocumentPicker.getDocumentAsync({type:ID_FILE_TYPES,multiple:false,copyToCacheDirectory:true});if(result.canceled)return;const asset=result.assets[0];if(ownerRef.current!==owner||!mounted.current)return;
   const picked={uri:asset.uri,name:asset.name,mimeType:asset.mimeType,size:asset.size};const problem=validateIdentitySubmission(method,picked,note);if(problem){setError(problem);return;}setFile(picked);setError('');
  }catch{setError('Could not open the file picker. Please try again.');}
 }
 async function submit(){
  if(lock.current===owner||busy)return;const problem=validateIdentitySubmission(method,file,note);if(problem){setError(problem);return;}
  lock.current=owner;setBusy(true);setError('');
  try{const value=await requestIdentityVerification(owner,method,file,note);if(mounted.current&&ownerRef.current===owner){setFile(null);apply(value);}}
  catch(err){if(mounted.current&&ownerRef.current===owner)setError(identityErrorMessage(err));}
  finally{if(lock.current===owner)lock.current=null;if(mounted.current&&ownerRef.current===owner)setBusy(false);}
 }
 const showForm=!loading&&(!record||record.status==='not_requested'||record.status==='rejected'||editing);
 return <SafeAreaView style={styles.screen}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
  <Pressable accessibilityRole="button" onPress={onBack} disabled={busy} style={styles.back}><Text style={styles.backText}>Back</Text></Pressable>
  <Text style={styles.title}>Verify your identity</Text>
  <Text style={styles.body}>Your assigned faculty must approve your identity before you can register a face. Choose the option that applies to you.</Text>
  {loading&&<View style={styles.card}><ActivityIndicator/><Text style={styles.body}>Checking approval…</Text></View>}
  {record?.status==='pending'&&!editing&&<View style={styles.card}>
   <Text style={styles.heading}>Waiting for faculty approval</Text><Text style={styles.body}>{record.method==='faculty_attestation'?'Visit your assigned instructor for an in-person identity check. They can approve you without an uploaded ID.':'Your ID has been submitted. Your assigned faculty will review it before face registration opens.'}</Text>
   {record.cached&&<Text style={styles.body}>This is your saved status. Connect online and refresh to check for approval.</Text>}
   <Pressable style={styles.secondary} accessibilityRole="button" onPress={()=>void refresh()} disabled={loading||busy}><Text style={styles.secondaryText}>Refresh approval status</Text></Pressable>
   <Pressable accessibilityRole="button" onPress={()=>{setMethod(record.method||'student_id');setNote(record.note||'');setFile(null);setEditing(true);}} disabled={busy}><Text style={styles.backText}>Correct my request</Text></Pressable>
  </View>}
  {record?.status==='rejected'&&<View style={styles.card}><Text style={styles.heading}>Please update your request</Text><Text style={styles.body}>{record.review_notes||'Ask your assigned faculty what needs correcting, then submit again.'}</Text></View>}
  {showForm&&<View style={styles.card}>
   {options.map(option=><Pressable accessibilityRole="radio" accessibilityState={{checked:method===option.value}} key={option.value} disabled={busy} style={[styles.option,method===option.value&&styles.selected]} onPress={()=>{setMethod(option.value);setFile(null);setError('');}}><Text style={styles.heading}>{method===option.value?'● ':'○ '}{option.label}</Text><Text style={styles.body}>{option.detail}</Text></Pressable>)}
   {method!=='faculty_attestation'&&<><Pressable style={styles.secondary} accessibilityRole="button" onPress={()=>void pick()} disabled={busy}><Text style={styles.secondaryText}>{file?'Choose another ID file':'Choose ID photo or PDF'}</Text></Pressable><Text style={styles.body}>{file?file.name:'JPG, PNG or PDF, up to 5 MB. Make the name and photo readable.'}</Text><Text style={styles.small}>Your ID is available only to you and authorized reviewers.</Text></>}
   <Text style={styles.heading}>Note to your faculty (optional)</Text><TextInput value={note} onChangeText={setNote} editable={!busy} maxLength={500} multiline placeholder="Explain anything your faculty needs to check" style={styles.input}/>
   <Pressable style={[styles.primary,busy&&styles.disabled]} accessibilityRole="button" disabled={busy} onPress={()=>void submit()}>{busy?<ActivityIndicator color="#fff"/>:<Text style={styles.primaryText}>{method==='faculty_attestation'?'Request in-person verification':'Submit for faculty approval'}</Text>}</Pressable>
  </View>}
  {!!error&&<View style={styles.error} accessibilityLiveRegion="polite"><Text style={styles.errorText}>{error}</Text><Pressable accessibilityRole="button" disabled={busy||loading} onPress={()=>void refresh()}><Text style={styles.backText}>Retry status check</Text></Pressable></View>}
 </ScrollView></SafeAreaView>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#f7f9fc'},content:{padding:20,gap:16,paddingBottom:40},title:{fontSize:26,fontWeight:'700',color:'#182b49'},body:{fontSize:15,lineHeight:22,color:'#42536c'},small:{fontSize:13,lineHeight:19,color:'#52637b'},heading:{fontSize:16,fontWeight:'600',color:'#182b49'},card:{backgroundColor:'#fff',padding:16,borderRadius:16,gap:14,borderWidth:1,borderColor:'#dce4ee'},option:{padding:14,borderWidth:1,borderColor:'#dce4ee',borderRadius:12,gap:6},selected:{borderColor:'#315b9d',backgroundColor:'#edf3ff'},input:{borderWidth:1,borderColor:'#cbd5e1',borderRadius:10,padding:12,minHeight:75,color:'#182b49',textAlignVertical:'top'},primary:{backgroundColor:'#182b49',padding:15,borderRadius:12,alignItems:'center'},primaryText:{color:'#fff',fontSize:16,fontWeight:'600'},secondary:{padding:13,borderWidth:1,borderColor:'#b5c5db',borderRadius:10,alignItems:'center'},secondaryText:{color:'#21466e',fontSize:15,fontWeight:'600'},back:{alignSelf:'flex-start',paddingVertical:6},backText:{color:'#245ca6',fontWeight:'600',fontSize:15},disabled:{opacity:.6},error:{padding:14,borderRadius:12,backgroundColor:'#fff0f0',gap:10},errorText:{color:'#a32727',fontSize:15,lineHeight:22},
});
