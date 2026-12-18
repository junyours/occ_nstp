import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,AppState,Image,Pressable,ScrollView,StatusBar,StyleSheet,Text,TextInput,View} from 'react-native';
import {SafeAreaView,useSafeAreaInsets} from 'react-native-safe-area-context';
import {Camera,useCameraPermission} from 'react-native-vision-camera';
import * as DocumentPicker from 'expo-document-picker';
import {Ionicons} from '@expo/vector-icons';
import {getModel} from '../../ml/faceEmbedding';
import {useFaceRecognition} from '../../hooks/useFaceRecognition';
import {useAuth} from '../../contexts/AuthContext';
import {api} from '../../api/client';
import {getAuthSnapshot} from '../../lib/offline/account';
import {syncFaceData} from '../../lib/offline/faceSync';
import {loadTemplate,clearTemplate} from '../../lib/offline/faceStore';
import {assessFaceTemplateReadiness} from '../../lib/offline/faceReadiness';
import {getRegistrationRequest,submitRegistrationRequest,type RegistrationPhotos,type RegistrationRequest} from '../../api/registrationRequest';
import {registrationRequestError,validateCombinedRegistration} from '../../lib/registrationRequest';
import {registrationStatus} from '../../lib/registrationStatus';
import {phtTime} from '../../utils/attendanceTime';
import {ID_FILE_TYPES,validateIdentitySubmission,type IdentityFile,type IdentityMethod} from '../../lib/identityVerification';
import {registrationTimer} from '../../ml/registrationTiming';
import {removeReviewCapture,type CaptureQuality} from '../../ml/reviewCapture';
import type {FacePose,PoseEmbeddings} from '../../types/face';

type Stage='form'|'capture'|'review'|'status';
const STEPS:{pose:FacePose;label:string;instruction:string}[]=[
  {pose:'front',label:'Front',instruction:'Look straight at the camera'},
  {pose:'left',label:'Left',instruction:'Turn slightly to your left'},
  {pose:'right',label:'Right',instruction:'Turn slightly to your right'},
];
const METHODS:{value:IdentityMethod;label:string;detail:string}[]=[
  {value:'student_id',label:'I have a school ID',detail:'Send a clear photo or PDF with your name, student number and photo visible.'},
  {value:'valid_id',label:'I have another valid ID',detail:'Your assigned instructor will compare the ID and face scans with your student record.'},
  {value:'faculty_attestation',label:'I do not have an ID yet',detail:'Ask your assigned instructor to verify you in person and approve this request.'},
];
const CAPTURE_COOLDOWN_MS=800;

export default function FaceRegistrationScreen({navigation}:{navigation:any}){
  const {user,refreshUser}=useAuth();const owner=String(user?.id??'');
  const ownerRef=useRef(owner);ownerRef.current=owner;
  const stateOwner=useRef(owner),ownerChanged=stateOwner.current!==owner;
  const mounted=useRef(true),generation=useRef(0),stepRef=useRef(0),submitting=useRef(false),refreshing=useRef(false),downloading=useRef(false);
  const photosRef=useRef<Partial<RegistrationPhotos>>({}),documentRef=useRef<IdentityFile|null>(null),uploadAbort=useRef<AbortController|null>(null);
  const captureTiming=useRef(registrationTimer()),lastCapture=useRef(0),scanStarted=useRef(false);
  const autoDownloadVersion=useRef(''),downloadedVersion=useRef('');
  const [stage,setStage]=useState<Stage>('form'),stageRef=useRef<Stage>('form');stageRef.current=stage;
  const [record,setRecord]=useState<RegistrationRequest|null>(null),[checking,setChecking]=useState(true),[busy,setBusy]=useState(false),[syncBusy,setSyncBusy]=useState(false);
  const [error,setError]=useState(''),[existing,setExisting]=useState(false),[needsOffice,setNeedsOffice]=useState(false),[ready,setReady]=useState(false);
  const [savedTemplate,setSavedTemplate]=useState(false);
  const [method,setMethod]=useState<IdentityMethod>('student_id'),[document,setDocument]=useState<IdentityFile|null>(null),[note,setNote]=useState('');
  const [captured,setCaptured]=useState<Partial<PoseEmbeddings>>({}),[photos,setPhotos]=useState<Partial<RegistrationPhotos>>({}),[stepIndex,setStepIndex]=useState(0),[cameraKey,setCameraKey]=useState(0);
  const [modelReady,setModelReady]=useState(false),[modelError,setModelError]=useState(''),[faceInOval,setFaceInOval]=useState(false),[notice,setNotice]=useState('');
  const [screenLight,setScreenLight]=useState(true),[quality,setQuality]=useState<CaptureQuality>('ready'),[saveSeconds,setSaveSeconds]=useState(0);
  const [previewSize,setPreviewSize]=useState({width:0,height:0});const insets=useSafeAreaInsets();
  const {hasPermission,requestPermission}=useCameraPermission();
  const currentStep=STEPS[stepIndex],allCaptured=stepIndex===3;
  const isCurrent=(who:string,version:number)=>mounted.current&&ownerRef.current===who&&generation.current===version;
  const name=[user?.first_name,user?.last_name].filter(Boolean).join(' ')||'Student';
  const studentNumber=user?.student?.student_id||user?.student_id||'Student number unavailable';

  const clearDraft=useCallback(()=>{
    for(const photo of Object.values(photosRef.current))void removeReviewCapture(photo);
    if(documentRef.current)void removeReviewCapture(documentRef.current);
    photosRef.current={};documentRef.current=null;setPhotos({});setCaptured({});setDocument(null);stepRef.current=0;setStepIndex(0);lastCapture.current=0;scanStarted.current=false;
  },[]);
  const warmModel=useCallback(()=>{setModelError('');void getModel().then(()=>{if(mounted.current)setModelReady(true)}).catch(()=>{if(mounted.current)setModelError('The face scanner could not start. Tap Retry scanner.');});},[]);
  useEffect(()=>{warmModel()},[warmModel]);
  useEffect(()=>{
    mounted.current=true;return()=>{mounted.current=false;generation.current++;uploadAbort.current?.abort();for(const photo of Object.values(photosRef.current))void removeReviewCapture(photo);if(documentRef.current)void removeReviewCapture(documentRef.current);};
  },[]);
  useEffect(()=>{
    stateOwner.current=owner;generation.current++;uploadAbort.current?.abort();submitting.current=false;refreshing.current=false;downloading.current=false;
    autoDownloadVersion.current='';downloadedVersion.current='';
    clearDraft();setRecord(null);setMethod('student_id');setNote('');setStage('form');setChecking(true);setBusy(false);setSyncBusy(false);setError('');setExisting(false);setNeedsOffice(false);setReady(false);setSavedTemplate(false);
  },[owner,clearDraft]);
  useEffect(()=>{if(!busy){setSaveSeconds(0);return;}const started=Date.now(),timer=setInterval(()=>setSaveSeconds(Math.floor((Date.now()-started)/1000)),1000);return()=>clearInterval(timer)},[busy]);
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),700);return()=>clearTimeout(timer)},[notice]);

  const refresh=useCallback(async(background=false)=>{
    if(!owner||refreshing.current||submitting.current)return;const version=generation.current;refreshing.current=true;if(!background)setChecking(true);setError('');
    try{
      const auth=await getAuthSnapshot();if(!auth||auth.userId!==owner)throw new Error('Sign in again on the correct account.');
      const results=await Promise.allSettled([getRegistrationRequest(owner),api.get('/student/face-status',{timeout:8000,headers:{Authorization:`Bearer ${auth.token}`}})]);
      const active=await getAuthSnapshot();if(!isCurrent(owner,version)||active?.userId!==owner||active.token!==auth.token)return;
      const face=results[1].status==='fulfilled'?results[1].value.data?.data:null;
      setExisting(face?.has_face===true);setNeedsOffice(face?.needs_review===true);
      if(results[0].status==='rejected'){
        if(face?.has_face||face?.needs_review){setStage('status');return;}throw results[0].reason;
      }
      const value=results[0].value;setRecord(value);
      if(value.status!=='not_requested'){
        setMethod(value.method||'student_id');
        if(value.needs_reenrollment&&!face?.has_face&&!face?.needs_review){setStage('form');setReady(false);}
        else if(value.status==='pending'||value.status==='approved'||face?.has_face||face?.needs_review)setStage('status');
        else if(stageRef.current!=='capture'&&stageRef.current!=='review')setStage('status');
      }else if(face?.has_face||face?.needs_review)setStage('status');
      const template=await loadTemplate(owner);if(!isCurrent(owner,version))return;setSavedTemplate(!!template);
      if(face&&face.has_face!==true&&template){await clearTemplate(owner);if(isCurrent(owner,version)){setReady(false);setSavedTemplate(false);}}
      else if(isCurrent(owner,version)){
        const savedReady=assessFaceTemplateReadiness(template).ready;
        const versionReady=value.status==='approved'&&!value.cached
          ?downloadedVersion.current===JSON.stringify([owner,value.id,value.version])&&savedReady:savedReady;
        setReady(registrationStatus({record:value,existing:face?.has_face===true,needsOffice:face?.needs_review===true,templateReady:versionReady}).ready);
      }
    }catch(err){if(isCurrent(owner,version))setError(registrationRequestError(err));}
    finally{if(isCurrent(owner,version)){refreshing.current=false;setChecking(false);}}
  },[owner]);
  useEffect(()=>{void refresh()},[refresh]);
  useEffect(()=>{const sub=AppState.addEventListener('change',state=>{if(state==='active'&&stageRef.current==='status'&&!submitting.current)void refresh(true)});return()=>sub.remove()},[refresh]);
  useEffect(()=>{if(record?.status!=='pending'||stage!=='status')return;const timer=setInterval(()=>void refresh(true),15000);return()=>clearInterval(timer)},[record?.status,stage,refresh]);

  const download=useCallback(async()=>{
    if(downloading.current||!registrationStatus({record,existing,needsOffice,templateReady:false}).templateAllowed)return;
    const version=generation.current;downloading.current=true;setSyncBusy(true);setError('');
    try{
      // Metadata never creates a template: sync downloads only the server-approved own-account vectors.
      const report=await syncFaceData(owner);if(!isCurrent(owner,version))return;
      if(!report.ok||!report.readiness?.ready){setReady(false);throw new Error(report.readiness?.message||'Connect online to download the approved face data. No offline template was confirmed.');}
      if(record?.status==='approved')downloadedVersion.current=JSON.stringify([owner,record.id,record.version]);
      setReady(true);setSavedTemplate(true);void refreshUser().catch(()=>{});
    }catch(err){if(isCurrent(owner,version))setError(registrationRequestError(err));}
    finally{if(isCurrent(owner,version)){downloading.current=false;setSyncBusy(false);}}
  },[owner,existing,needsOffice,record?.id,record?.version,record?.status,record?.needs_reenrollment,refreshUser]);
  useEffect(()=>{
    if(record?.status!=='approved'||record.needs_reenrollment||record.cached||needsOffice)return;
    const key=JSON.stringify([owner,record.id,record.version]);
    if(autoDownloadVersion.current===key)return;
    autoDownloadVersion.current=key;setReady(false);void download();
  },[owner,record?.id,record?.status,record?.version,record?.cached,record?.needs_reenrollment,needsOffice,download]);

  const {device,frameOutput,isScanning,livenessPrompt}=useFaceRecognition({
    mode:'register',captureOwner:user?.id,previewSize,capturePhotoForReview:true,
    autoScan:stage==='capture'&&modelReady&&!checking&&!allCaptured&&!existing&&!needsOffice&&!busy&&!error,
    targetPose:stage==='capture'&&!checking&&!allCaptured&&!existing&&!needsOffice&&!error?currentStep?.pose:null,
    onOvalStateChange:setFaceInOval,onCaptureQualityChange:setQuality,
    onCapturedPhoto:(pose,photo)=>{
      if(ownerRef.current!==owner||stageRef.current!=='capture'||STEPS[stepRef.current]?.pose!==pose){void removeReviewCapture(photo);return;}
      const previous=photosRef.current[pose];if(previous&&previous.uri!==photo.uri)void removeReviewCapture(previous);
      photosRef.current={...photosRef.current,[pose]:photo};setPhotos({...photosRef.current});
    },
    onCapturePhotoError:message=>{if(ownerRef.current===owner&&stageRef.current==='capture')setError(message)},
    onCaptured:embedding=>{
      if(ownerRef.current!==owner||stageRef.current!=='capture'||submitting.current||error)return;
      const at=Date.now();if(at-lastCapture.current<CAPTURE_COOLDOWN_MS)return;
      const index=stepRef.current,pose=STEPS[index]?.pose;if(!pose)return;
      if(!photosRef.current[pose]){setError('The review photo was not captured. Retake this scan.');return;}
      lastCapture.current=at;stepRef.current=index+1;captureTiming.current(`pose_${pose}`);setCaptured(previous=>({...previous,[pose]:embedding}));setStepIndex(index+1);setFaceInOval(false);
      setNotice(index<2?`${STEPS[index].label} saved. Turn slightly to your ${STEPS[index+1].pose}.`:'All three face captures are ready.');
    },
  });
  useEffect(()=>{if(stage==='capture'&&allCaptured)setStage('review')},[stage,allCaptured]);
  useEffect(()=>{if(stage==='capture'&&modelReady&&!checking&&!scanStarted.current){scanStarted.current=true;captureTiming.current=registrationTimer();captureTiming.current('capture_started');}},[stage,modelReady,checking,cameraKey]);
  useEffect(()=>{if(stage==='capture'&&!hasPermission)void requestPermission()},[stage,hasPermission,requestPermission]);

  async function pickId(){
    const version=generation.current;setError('');
    try{const result=await DocumentPicker.getDocumentAsync({type:ID_FILE_TYPES,multiple:false,copyToCacheDirectory:true});if(result.canceled)return;const asset=result.assets[0];
      if(!isCurrent(owner,version)){void removeReviewCapture(asset);return;}
      const chosen:IdentityFile={uri:asset.uri,name:asset.name,mimeType:asset.mimeType,size:asset.size};const problem=validateIdentitySubmission(method,chosen,note);if(problem){void removeReviewCapture(chosen);setError(problem);return;}
      if(documentRef.current)void removeReviewCapture(documentRef.current);documentRef.current=chosen;setDocument(chosen);
    }catch{if(isCurrent(owner,version))setError('Could not open the ID picker. Please try again.');}
  }
  function startCapture(){const problem=validateIdentitySubmission(method,document,note);if(problem){setError(problem);return;}setError('');setStage('capture');}
  function retake(){generation.current++;stepRef.current=0;lastCapture.current=0;scanStarted.current=false;for(const photo of Object.values(photosRef.current))void removeReviewCapture(photo);photosRef.current={};setPhotos({});setCaptured({});setStepIndex(0);setError('');setNotice('');setCameraKey(v=>v+1);setStage('capture');}
  async function submit(){
    if(submitting.current)return;
    const input={method,document,note,version:record?.version??0,embeddings:captured as PoseEmbeddings,photos:photosRef.current as RegistrationPhotos};
    const problem=validateCombinedRegistration(input);if(problem){setError(problem);return;}
    const version=generation.current;submitting.current=true;setBusy(true);setError('');uploadAbort.current=new AbortController();captureTiming.current('uploading');
    try{const value=await submitRegistrationRequest(owner,input,uploadAbort.current.signal);if(!isCurrent(owner,version))return;
      captureTiming.current('review_pending');setRecord(value);setReady(false);setStage('status');clearDraft();
    }catch(err){if(isCurrent(owner,version))setError(registrationRequestError(err));}
    finally{if(isCurrent(owner,version)){submitting.current=false;setBusy(false);uploadAbort.current=null;}}
  }
  function editRequest(){if(busy)return;generation.current++;clearDraft();setError('');setNote(record?.note||'');setMethod(record?.method||'student_id');setStage('form');}
  const Action=({text,onPress,secondary=false,disabled=false}:{text:string;onPress:()=>void;secondary?:boolean;disabled?:boolean})=><Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[secondary?styles.secondary:styles.primary,disabled&&styles.disabled]}><Text style={secondary?styles.secondaryText:styles.primaryText}>{text}</Text></Pressable>;
  const Profile=()=> <View style={styles.profile}><Text style={styles.heading}>{name}</Text><Text style={styles.body}>{studentNumber}</Text><Text style={styles.small}>{user?.student?.course||user?.course||'Student account'}{user?.student?.section||user?.section?` · Section ${user?.student?.section||user?.section}`:''}</Text></View>;
  const PhotoRow=()=> <View style={styles.photoRow}>{STEPS.map(step=><View key={step.pose} style={styles.photoItem}>{photos[step.pose]?<Image accessibilityLabel={`${step.label} submitted face preview`} source={{uri:photos[step.pose]!.uri}} style={styles.facePhoto}/>:<View style={styles.facePhoto}/>}<Text style={styles.small}>{step.label}</Text></View>)}</View>;
  const ErrorBox=()=>error?<View style={styles.error} accessibilityLiveRegion="polite"><Text style={styles.errorText}>{error}</Text></View>:null;
  const statusView=registrationStatus({record,existing,needsOffice,templateReady:ready,templatePresent:savedTemplate});

  if(ownerChanged)return <SafeAreaView style={styles.screen}><View style={styles.center}><ActivityIndicator/><Text style={styles.body}>Opening this account’s registration…</Text></View></SafeAreaView>;
  if(stage==='capture'&&!checking&&!existing&&!needsOffice){
    if(!modelReady||modelError||!hasPermission||!device)return <SafeAreaView style={styles.screen}><View style={styles.center}>
      <Text style={styles.title}>{modelError?'Scanner unavailable':!hasPermission?'Camera permission required':!device?'Front camera unavailable':'Preparing face scanner'}</Text>
      <Text style={styles.body}>{modelError||(!hasPermission?'Allow camera access to capture your face for review.':!device?'Close other camera apps and try again.':'The model is loading on this phone.')}</Text>
      {!modelReady&&!modelError&&<ActivityIndicator/>}{modelError&&<Action text="Retry scanner" onPress={warmModel}/>}{!hasPermission&&<Action text="Allow camera" onPress={()=>void requestPermission()}/>}<Action text="Back to identification" secondary onPress={()=>setStage('form')}/>
    </View></SafeAreaView>;
    const qualityText=quality==='dark'?'Too dark. Face a light source.':quality==='glare'?'Too bright. Move away from direct glare.':quality==='blurry'?'Hold still so your face is clear.':'Even lighting. Keep your eyes naturally open.';
    return <View style={styles.camera} onLayout={e=>setPreviewSize(e.nativeEvent.layout)}><StatusBar barStyle="dark-content"/>
      <Camera key={cameraKey} style={StyleSheet.absoluteFill} device={device} isActive={stage==='capture'&&!error} outputs={[frameOutput]} resizeMode="cover"/>
      {screenLight&&<View pointerEvents="none" style={[StyleSheet.absoluteFill,styles.screenLight]}/>}
      <View style={[styles.cameraTop,{paddingTop:insets.top+10}]}>
        <View style={styles.topActions}><Action text="Back" secondary onPress={()=>{setError('');setStage('form')}}/><Action text={`Screen light ${screenLight?'on':'off'}`} secondary onPress={()=>setScreenLight(v=>!v)}/></View>
        <View style={styles.poseRow}>{STEPS.map((step,index)=><View key={step.pose} style={[styles.posePill,index===stepIndex&&styles.activePose,captured[step.pose]!=null&&styles.donePose]}><Text style={[styles.poseText,index===stepIndex&&styles.activePoseText]}>{captured[step.pose]?'✓ ':''}{step.label}</Text></View>)}</View>
      </View>
      <View pointerEvents="none" style={styles.ovalWrap}><View style={[styles.oval,{borderColor:faceInOval?'#20bd84':'#eaf0f8'}]}/></View>
      <View style={[styles.cameraFeedback,{bottom:Math.max(22,insets.bottom+12)}]} accessibilityLiveRegion="polite">
        <View style={styles.statusLine}><Ionicons name={faceInOval?'checkmark-circle':'scan-outline'} color="#1a3757" size={20}/><Text style={styles.feedbackText}>{error||notice||livenessPrompt||currentStep?.instruction}</Text></View>
        <Text style={styles.small}>{qualityText}</Text>{currentStep?.pose!=='front'&&<Text style={styles.small}>A small turn is enough. Stop turning when the countdown starts.</Text>}
        <Text style={styles.small}>Photos and face data stay pending until your instructor approves.</Text>
        {isScanning&&<ActivityIndicator color="#1a3757"/>}{(stepIndex>0||error)&&<Action text="Retake all three scans" secondary onPress={retake}/>}</View>
    </View>;
  }
  return <SafeAreaView style={styles.screen}><StatusBar barStyle="dark-content"/><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
    <Pressable accessibilityRole="button" disabled={busy} onPress={()=>navigation.goBack()}><Text style={styles.back}>Back</Text></Pressable>
    {checking?<View style={styles.center}><ActivityIndicator/><Text style={styles.body}>Checking your registration…</Text></View>:stage==='form'?<>
      <Text style={styles.eyebrow}>Step 1 · Identification</Text><Text style={styles.title}>Register your identity and face</Text><Text style={styles.body}>Submit your ID and face scans together. Your assigned instructor reviews them before face attendance is enabled.</Text><Profile/>
      {METHODS.map(option=><Pressable key={option.value} accessibilityRole="radio" accessibilityState={{checked:method===option.value}} style={[styles.option,method===option.value&&styles.optionSelected]} onPress={()=>{setMethod(option.value);setError('');if(documentRef.current)void removeReviewCapture(documentRef.current);documentRef.current=null;setDocument(null);}}><Text style={styles.heading}>{method===option.value?'● ':'○ '}{option.label}</Text><Text style={styles.body}>{option.detail}</Text></Pressable>)}
      {method==='faculty_attestation'?<View style={styles.notice}><Text style={styles.heading}>In-person verification required</Text><Text style={styles.body}>You may submit face scans now. Meet your assigned instructor so they can verify your identity in person and approve the request.</Text></View>:<View style={styles.card}>
        {document?.mimeType?.startsWith('image/')&&<Image source={{uri:document.uri}} accessibilityLabel="Selected ID preview" resizeMode="contain" style={styles.idPreview}/>}
        <Action text={document?'Replace ID file':'Choose ID photo or PDF'} secondary onPress={()=>void pickId()}/><Text style={styles.small}>{document?.name||'JPG, PNG or PDF · up to 5 MB. Your ID is visible only to authorized reviewers.'}</Text>
      </View>}
      <Text style={styles.heading}>Note for your instructor (optional)</Text><TextInput value={note} onChangeText={setNote} maxLength={500} multiline placeholder="Anything your instructor needs to check" style={styles.input}/><ErrorBox/>
      <Action text="Continue to face scan" onPress={startCapture} disabled={method!=='faculty_attestation'&&!document}/>
      {error&&<Action text="Refresh server status" secondary onPress={()=>void refresh()}/>}
    </>:stage==='review'?<>
      <Text style={styles.eyebrow}>Step 3 · Review and submit</Text><Text style={styles.title}>Check your registration</Text><Profile/>
      {method==='faculty_attestation'?<View style={styles.notice}><Text style={styles.heading}>No ID · instructor verification</Text><Text style={styles.body}>Your assigned instructor must meet and verify you in person before approval.</Text></View>:<View style={styles.card}><Text style={styles.heading}>Selected identification</Text>{document?.mimeType?.startsWith('image/')&&<Image source={{uri:document.uri}} accessibilityLabel="Identification for review" resizeMode="contain" style={styles.idPreview}/>}<Text style={styles.body}>{document?.name}</Text></View>}
      <Text style={styles.heading}>Face captures</Text><PhotoRow/><View style={styles.notice}><Text style={styles.body}>These captures are for faculty review. They are not an approved face template and cannot authorize attendance.</Text></View><ErrorBox/>
      {busy?<View style={styles.card}><ActivityIndicator/><Text style={styles.body}>{saveSeconds>=6?`Sending ID and face scans (${saveSeconds}s)…`:'Sending your registration for faculty review…'}</Text></View>:<><Action text={error?'Retry submission':'Send for faculty approval'} onPress={()=>void submit()}/><Action text="Retake face scans" secondary onPress={retake}/><Action text="Edit identification" secondary onPress={()=>{setError('');setStage('form')}}/>{error&&<Action text="Check whether submission arrived" secondary onPress={()=>void refresh()}/>}</>}
      <Text style={styles.small}>Keep this screen open while retrying. Leaving removes this phone’s unsubmitted ID and face-photo draft.</Text>
    </>:<>
      <Text style={styles.eyebrow}>Registration status</Text><Profile/>
      <Ionicons name={needsOffice||statusView.requiresNewScans?'alert-circle-outline':statusView.ready?'shield-checkmark-outline':statusView.approved||statusView.legacyActive?'checkmark-circle-outline':'time-outline'} size={58} color={needsOffice||statusView.requiresNewScans?'#a86516':'#1a3757'} style={styles.statusIcon}/>
      <Text style={styles.title}>{needsOffice?'Office review required':statusView.requiresNewScans?'New face scans required':statusView.ready?'Ready for face attendance':statusView.approved?'Registration approved':statusView.legacyActive?'Active registration':record?.status==='changes_requested'?'Please update your registration':record?.status==='rejected'?'Registration not approved':'Waiting for faculty approval'}</Text>
      <View style={styles.card}>
        <Text style={styles.heading}>Faculty decision: {statusView.decisionLabel}</Text>
        {statusView.legacyActive&&<Text style={styles.body}>Registration: Active registration</Text>}
        <Text style={styles.body}>Face data on this phone: {statusView.faceDataLabel}</Text>
        {!!statusView.reviewerName&&<Text style={styles.small}>Reviewed by: {statusView.reviewerName}</Text>}
        {!!statusView.reviewedAt&&<Text style={styles.small}>Reviewed: {phtTime(statusView.reviewedAt)} PHT</Text>}
      </View>
      <Text style={styles.body}>{needsOffice?'Your older or incomplete face registration was preserved. Ask the NSTP office to review it and authorize new scans.':statusView.requiresNewScans?'The previous approval no longer has an active face template. Ask your instructor to review new scans.':statusView.ready?`Your account’s ${statusView.legacyActive?'active':'approved'} face data is saved on this phone. Open your class and refresh offline setup before disconnecting.`:statusView.approved?'Connect online to download the approved face data for this account before using offline attendance.':statusView.legacyActive?'This account has an existing active face registration. Connect online to save its face data on this phone before using offline attendance.':record?.status==='changes_requested'||record?.status==='rejected'?'Read your instructor’s note, then update and resubmit your registration.':record?.method==='faculty_attestation'?'Your request includes the face captures. Meet your assigned instructor for the required in-person identity check.':'Your instructor can now review your ID and all three face captures together.'}</Text>
      {!!record?.review_notes&&<View style={styles.notice}><Text style={styles.heading}>Instructor review note</Text><Text style={styles.body}>{record.review_notes}</Text></View>}
      {record?.cached&&<Text style={styles.small}>Showing saved status. Go online and refresh for the latest decision.</Text>}
      {!statusView.templateAllowed&&<View style={styles.notice}><Text style={styles.body}>Face-template download and face attendance stay locked until this registration is approved and active.</Text></View>}
      <ErrorBox/>{syncBusy&&<ActivityIndicator/>}
      {statusView.canDownload&&<Action text={statusView.legacyActive?'Download active face data':'Download approved face data'} disabled={syncBusy} onPress={()=>void download()}/>}
      <Action text="Refresh registration status" secondary disabled={syncBusy} onPress={()=>void refresh()}/>
      {!existing&&!needsOffice&&(record?.status==='changes_requested'||record?.status==='rejected')&&<Action text="Edit and resubmit" onPress={editRequest}/>}
      <Action text="Done" secondary onPress={()=>navigation.goBack()}/>
    </>}
  </ScrollView></SafeAreaView>;
}

const styles=StyleSheet.create({
  screen:{flex:1,backgroundColor:'#f5f7fb'},content:{padding:20,gap:15,paddingBottom:40},center:{flex:1,alignItems:'center',justifyContent:'center',padding:24,gap:16},eyebrow:{fontSize:13,color:'#8c6a1a',fontWeight:'600'},title:{fontSize:25,fontWeight:'700',color:'#182b49'},heading:{fontSize:16,fontWeight:'600',color:'#182b49'},body:{fontSize:15,lineHeight:22,color:'#42536c'},small:{fontSize:13,lineHeight:19,color:'#52637b'},back:{color:'#275b99',fontSize:15,fontWeight:'600',paddingVertical:6},profile:{gap:3,padding:14,borderRadius:12,backgroundColor:'#fff',borderWidth:1,borderColor:'#dce4ee'},card:{backgroundColor:'#fff',borderRadius:14,padding:14,gap:12,borderWidth:1,borderColor:'#dce4ee'},option:{padding:15,gap:6,borderRadius:12,borderWidth:1,borderColor:'#dce4ee',backgroundColor:'#fff'},optionSelected:{borderColor:'#315b9d',backgroundColor:'#edf3ff'},notice:{backgroundColor:'#fff5d9',padding:14,borderRadius:12,gap:7},input:{borderWidth:1,borderColor:'#cbd5e1',backgroundColor:'#fff',borderRadius:10,padding:12,minHeight:76,fontSize:15,color:'#182b49',textAlignVertical:'top'},primary:{padding:14,alignItems:'center',justifyContent:'center',backgroundColor:'#182b49',borderRadius:12,minHeight:46},primaryText:{fontSize:16,fontWeight:'600',color:'#fff'},secondary:{padding:12,alignItems:'center',justifyContent:'center',backgroundColor:'#f1f5fb',borderColor:'#b5c5db',borderWidth:1,borderRadius:11,minHeight:44},secondaryText:{fontSize:14,fontWeight:'600',color:'#21466e'},disabled:{opacity:.5},error:{padding:14,borderRadius:12,backgroundColor:'#fff0f0'},errorText:{color:'#a32727',fontSize:15,lineHeight:22},idPreview:{width:'100%',height:170,borderRadius:8,backgroundColor:'#e6ebf3'},photoRow:{flexDirection:'row',gap:9},photoItem:{flex:1,gap:6,alignItems:'center'},facePhoto:{width:'100%',aspectRatio:1,borderRadius:12,backgroundColor:'#e6ebf3'},statusIcon:{alignSelf:'center',marginTop:8},camera:{flex:1,backgroundColor:'#fff'},screenLight:{borderWidth:18,borderColor:'#fff'},cameraTop:{position:'absolute',top:0,left:0,right:0,paddingHorizontal:24,gap:14},topActions:{flexDirection:'row',justifyContent:'space-between',gap:8},poseRow:{flexDirection:'row',justifyContent:'center',gap:8},posePill:{paddingHorizontal:16,paddingVertical:8,borderRadius:18,backgroundColor:'#f5f7fb',borderWidth:1,borderColor:'#d4dfea'},activePose:{backgroundColor:'#1c3759',borderColor:'#6ca7ee'},donePose:{backgroundColor:'#d8f6e9',borderColor:'#3ab58e'},poseText:{color:'#1c3759',fontSize:14,fontWeight:'600'},activePoseText:{color:'#fff'},ovalWrap:{...StyleSheet.absoluteFillObject,alignItems:'center',justifyContent:'center'},oval:{width:260,height:320,borderRadius:160,borderWidth:3},cameraFeedback:{position:'absolute',left:22,right:22,backgroundColor:'#f7fafc',padding:16,borderRadius:14,gap:9,borderWidth:1,borderColor:'#d9e4f1'},statusLine:{flexDirection:'row',alignItems:'center',gap:8},feedbackText:{flex:1,fontSize:17,lineHeight:24,fontWeight:'600',color:'#1a3757'},
});
