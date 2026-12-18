import React,{useEffect,useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {useSearchParams} from 'react-router-dom';
import {useAuth} from '../hooks/useAuth';
import {canApproveFaceRegistration,FaceRegistrationReviewError,listFaceRegistrations,reviewFaceRegistration,type FaceRegistrationReview,type FaceRegistrationStatus,type FaceReviewAction} from '../../services/faceRegistrationReviews';

const actionLabels:Record<FaceReviewAction,string>={approve:'Approve registration',reenroll:'Require new scans',archive:'Archive registration'};
const statusLabel=(status:FaceRegistrationStatus)=>status==='active'?'Active':'Needs review';
function displayDate(value:string|null){if(!value)return 'Not available';const date=new Date(value);return Number.isNaN(date.getTime())?'Not available':date.toLocaleString('en-PH',{timeZone:'Asia/Manila'});}

export default function FaceRegistrationReviews(){
  const {user}=useAuth();
  const [searchParams]=useSearchParams();
  const prefilledSearch=searchParams.get('search')??'';
  const owner=user?.id==null?'':`${user.id}:${user.role}`;
  const allowed=['admin','super_admin','faculty'].includes(user?.role);
  const [status,setStatus]=useState<'all'|FaceRegistrationStatus>(()=>prefilledSearch.trim()?'all':'needs_review');
  const [search,setSearch]=useState(()=>prefilledSearch),[debounced,setDebounced]=useState(()=>prefilledSearch.trim()),[page,setPage]=useState(1);
  const [selection,setSelection]=useState<{owner:string;row:FaceRegistrationReview}|null>(null);
  const selected=selection?.owner===owner?selection.row:null;
  const [action,setAction]=useState<FaceReviewAction>('approve'),[reason,setReason]=useState('');
  const [confirmed,setConfirmed]=useState(false),[archiveConfirmed,setArchiveConfirmed]=useState(false);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const generation=useRef(0),pending=useRef<{generation:number;controller:AbortController}|null>(null);
  useEffect(()=>{setSearch(prefilledSearch);setStatus(prefilledSearch.trim()?'all':'needs_review');setPage(1)},[prefilledSearch]);
  useEffect(()=>{const timer=setTimeout(()=>{setDebounced(search.trim());setPage(1)},250);return()=>clearTimeout(timer)},[search]);
  useEffect(()=>{
    generation.current++;pending.current?.controller.abort();pending.current=null;
    setSelection(null);setBusy(false);setMessage('');setError('');setPage(1);
  },[owner]);
  useEffect(()=>()=>{generation.current++;pending.current?.controller.abort();pending.current=null},[]);
  const query=useQuery({queryKey:['face-registration-reviews',owner,status,debounced,page],queryFn:({signal})=>listFaceRegistrations(status,debounced,page,signal),enabled:!!owner&&allowed,refetchInterval:30000,retry:false,gcTime:0});
  const rows=query.data?.data??[];
  function open(row:FaceRegistrationReview){
    if(pending.current)return;
    generation.current++;setSelection({owner,row});setAction(canApproveFaceRegistration(row)?'approve':'reenroll');
    setReason('');setConfirmed(false);setArchiveConfirmed(false);setError('');setMessage('');
  }
  function close(){if(pending.current)return;generation.current++;setSelection(null);setError('')}
  async function decide(){
    if(!selected||pending.current||!allowed)return;
    if(!confirmed||reason.trim().length<3||(action!=='approve'&&!archiveConfirmed))return;
    const requestGeneration=generation.current,controller=new AbortController();
    const operation={generation:requestGeneration,controller};pending.current=operation;
    setBusy(true);setError('');
    try{
      await reviewFaceRegistration(selected,action,reason,confirmed,controller.signal);
      if(requestGeneration!==generation.current||controller.signal.aborted)return;
      setSelection(null);
      setMessage(action==='approve'?'Face registration reviewed and approved.':action==='reenroll'?'Previous face scans were archived. The student can capture new scans after identity approval.':'Face registration archived. The student record and review snapshot were retained.');
      await query.refetch();
    }catch(e){
      if(requestGeneration!==generation.current||controller.signal.aborted)return;
      if(e instanceof FaceRegistrationReviewError&&e.status===409){
        setSelection(null);setError(`${e.message} The list has been refreshed. Open the student again before submitting another review.`);
        await query.refetch();
      }else setError((e as Error).message||'Could not save this review. Refresh the list and try again.');
    }finally{
      if(pending.current===operation){pending.current=null;setBusy(false)}
    }
  }
  if(!allowed)return <p role="alert" className="rounded-lg bg-red-50 text-red-800 p-4">Your account cannot review face registrations.</p>;
  const canApprove=selected?canApproveFaceRegistration(selected):false;
  return <section className="space-y-5">
    <header><h1 className="text-2xl font-bold text-slate-900">Face registrations</h1><p className="mt-1 text-slate-600">Review existing face scans and help students register again when needed. {user?.role==='faculty'?'Only students in your active assigned classes are shown.':'Search by student name or student ID.'}</p></header>
    <div className="rounded-xl border bg-amber-50 text-amber-900 p-4">Older scans cannot be converted into current scans by approving them. Verify the student, then choose <strong>Require new scans</strong> when a registration uses an older scanner.</div>
    <div className="bg-white border rounded-xl p-4 flex flex-wrap items-end gap-3">
      <label className="flex-1 min-w-56">Search student<input className="input w-full mt-1" placeholder="Name or student ID" value={search} disabled={busy} onChange={e=>setSearch(e.target.value)}/></label>
      <label>Status<select className="input block mt-1" value={status} disabled={busy} onChange={e=>{setStatus(e.target.value as 'all'|FaceRegistrationStatus);setPage(1)}}><option value="needs_review">Needs review</option><option value="active">Active</option><option value="all">All registrations</option></select></label>
      <button className="btn btn-secondary" disabled={busy||query.isFetching} onClick={()=>query.refetch()}>{query.isFetching?'Refreshing…':'Refresh'}</button>
    </div>
    {message&&<p role="status" className="rounded-lg bg-emerald-50 text-emerald-800 p-3">{message}</p>}
    {!selected&&error&&<p role="alert" className="rounded-lg bg-red-50 text-red-800 p-3">{error}</p>}
    {query.error&&<p role="alert" className="rounded-lg bg-red-50 text-red-800 p-3">{(query.error as Error).message}</p>}
    <div className="bg-white border rounded-xl overflow-x-auto"><table className="w-full text-left"><thead className="bg-slate-900 text-white"><tr>{['Student','Student ID','Status','Scanner / scans','Last updated (PHT)','Action'].map(label=><th className="p-3" key={label}>{label}</th>)}</tr></thead><tbody>
      {query.isLoading?<tr><td colSpan={6} className="p-6">Loading face registrations…</td></tr>:rows.map(row=><tr key={row.student.id} className="border-b"><td className="p-3 font-medium">{row.student.name}</td><td className="p-3">{row.student.student_id}</td><td className="p-3"><span className={`inline-block rounded-full px-3 py-1 text-sm ${row.status==='active'?'bg-emerald-50 text-emerald-800':'bg-amber-50 text-amber-900'}`}>{statusLabel(row.status)}</span></td><td className="p-3">{row.pipeline_version==='aligned-v3'?'Current scanner':'Older or mixed scans'}<div className="text-sm text-slate-500">{row.poses_count} of 3 poses</div></td><td className="p-3 text-sm">{displayDate(row.updated_at)}</td><td className="p-3"><button className="btn btn-secondary" disabled={busy} onClick={()=>open(row)}>Review</button></td></tr>)}
      {!query.isLoading&&!rows.length&&!query.error&&<tr><td colSpan={6} className="p-6 text-slate-600">No face registrations match these filters.</td></tr>}
    </tbody></table></div>
    <div className="flex flex-wrap gap-3 justify-between items-center"><span>{query.data?.meta.total??0} registrations · Page {query.data?.meta.current_page??page} of {query.data?.meta.last_page??1}</span><div className="flex gap-2"><button className="btn btn-secondary" disabled={busy||page<=1||query.isFetching} onClick={()=>setPage(value=>value-1)}>Previous</button><button className="btn btn-secondary" disabled={busy||!query.data||page>=query.data.meta.last_page||query.isFetching} onClick={()=>setPage(value=>value+1)}>Next</button></div></div>
    {selected&&<div className="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="face-review-title"><form className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4" onSubmit={event=>{event.preventDefault();void decide()}}>
      <header className="flex justify-between items-start gap-4"><div><h2 id="face-review-title" className="text-xl font-bold">{selected.student.name}</h2><p>{selected.student.student_id} · {statusLabel(selected.status)}</p></div><button type="button" className="btn btn-secondary" disabled={busy} onClick={close}>Close</button></header>
      <div className="rounded-lg bg-slate-50 p-3">{selected.poses_count} of 3 poses · {selected.pipeline_version==='aligned-v3'?'Current scanner':'Older or mixed scans'}<br/><span className="text-sm text-slate-600">Last updated: {displayDate(selected.updated_at)} PHT</span></div>
      {!canApprove&&<p className="rounded-lg bg-amber-50 text-amber-900 p-3">This registration uses older or incomplete scans. Approval cannot convert these scans. Verify the student and require new scans instead.</p>}
      <fieldset disabled={busy} className="space-y-2"><legend className="font-semibold mb-2">Review action</legend>{(['approve','reenroll','archive'] as FaceReviewAction[]).map(option=><label key={option} className={`flex gap-2 items-center border rounded-lg p-3 ${option==='approve'&&!canApprove?'opacity-60':''}`}><input type="radio" name="face-review-action" value={option} checked={action===option} disabled={option==='approve'&&!canApprove} onChange={()=>{setAction(option);setArchiveConfirmed(false)}}/>{actionLabels[option]}</label>)}</fieldset>
      <label className="flex gap-2 items-start"><input type="checkbox" className="mt-1" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/><span>I verified this student's identity using their ID or an in-person check against their student record.</span></label>
      <label className="block">Review reason<textarea className="input block w-full mt-1" required minLength={3} maxLength={500} rows={3} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)} placeholder="Explain your identity check and why this action is needed"/></label>
      {action!=='approve'&&<div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2"><p>The current face scans will be removed from attendance matching after a review snapshot is retained. The student record will remain. New scans require identity approval.</p><label className="flex gap-2 items-start"><input type="checkbox" className="mt-1" disabled={busy} checked={archiveConfirmed} onChange={e=>setArchiveConfirmed(e.target.checked)}/><span>I confirm that I want to {action==='reenroll'?'require new face scans for':'archive the current face registration of'} <strong>{selected.student.name}</strong> ({selected.student.student_id}).</span></label></div>}
      {error&&<p role="alert" className="rounded-lg bg-red-50 text-red-800 p-3">{error}</p>}
      <div className="flex justify-end gap-3"><button type="button" className="btn btn-secondary" disabled={busy} onClick={close}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy||!confirmed||reason.trim().length<3||(action==='approve'&&!canApprove)||(action!=='approve'&&!archiveConfirmed)}>{busy?'Saving review…':actionLabels[action]}</button></div>
    </form></div>}
  </section>;
}
