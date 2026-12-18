import React, { useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';

interface Comment {id:number;body:string;parent_id:number|null;first_name:string;last_name:string;role:string;created_at:string}
interface Summary {liked:boolean;following:boolean;likes_count:number;comments_count:number}
interface Discussion {data:Comment[];summary:Summary;meta:{current_page:number;last_page:number}}
export default function BulletinDiscussion({id,commentId}:{id:number;commentId?:number}) {
  const {user}=useAuth();const client=useQueryClient();
  const [body,setBody]=useState(''),[reply,setReply]=useState<number|null>(null),[page,setPage]=useState(0),[busy,setBusy]=useState(false);
  const submission=useRef<string|null>(null);
  const inputRef=useRef<TextInput>(null);
  const sending=useRef(false);
  const [postedComment,setPostedComment]=useState<number|undefined>();
  const focusedComment=postedComment??commentId;
  const query=useQuery({queryKey:['bulletin-discussion',user?.id,id,page,focusedComment],queryFn:async({signal})=>(await api.get(`/bulletin/${id}/discussion?page=${page||1}${!page&&focusedComment?`&comment_id=${focusedComment}`:''}`,{signal})).data as Discussion,enabled:Number.isInteger(id)&&id>0&&!!user?.id,refetchInterval:30000});
  const summary=query.data?.summary;
  async function refresh(){await client.invalidateQueries({queryKey:['bulletin-discussion',user?.id,id]});await client.invalidateQueries({queryKey:['bulletin']});}
  async function change(kind:'like'|'follow') {if(busy||!summary)return;setBusy(true);try{await api.put(`/bulletin/${id}/${kind}`,kind==='like'?{liked:!summary.liked}:{following:!summary.following});await refresh();}catch(error:any){Alert.alert('Could not update post',error?.response?.data?.message||error.message);}finally{setBusy(false);}}
  async function post(){if(sending.current||busy||!body.trim()||!summary)return;sending.current=true;setBusy(true);const clientId=submission.current??(submission.current=`comment-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    try{const response=await api.post(`/bulletin/${id}/comments`,{body:body.trim(),parent_id:reply,client_id:clientId});setBody('');setReply(null);submission.current=null;setPostedComment(response.data.data.id);setPage(0);await refresh();}
    catch(error:any){Alert.alert('Could not post comment',error?.response?.data?.message||error.message);}finally{sending.current=false;setBusy(false);}}
  return <View style={styles.panel}>
    <Text style={styles.heading}>Comments &amp; replies</Text>
    <Text style={styles.muted}>Ask a question or join the discussion. Connect to the internet to post.</Text>
    <View style={styles.actions}><TouchableOpacity disabled={busy||!summary} onPress={()=>change('like')} accessibilityRole="button" accessibilityState={{selected:!!summary?.liked}}><Text style={styles.action}>{summary?.liked?'Liked':'Like'} · {summary?.likes_count??0}</Text></TouchableOpacity><Text style={styles.muted}>{summary?.comments_count??0} comments</Text><TouchableOpacity disabled={busy||!summary} onPress={()=>change('follow')} accessibilityRole="button" accessibilityState={{selected:!!summary?.following}}><Text style={styles.action}>{summary?.following?'Following updates':'Follow updates'}</Text></TouchableOpacity></View>
    {query.isLoading&&<Text style={styles.muted}>Loading conversation…</Text>}
    {query.error&&<TouchableOpacity onPress={()=>query.refetch()}><Text style={styles.error}>Could not load this conversation. Tap to retry.</Text></TouchableOpacity>}
    {query.data?.data.length===0&&<Text style={styles.muted}>No comments yet. Be the first to comment.</Text>}
    {query.data?.data.map(comment=><View key={comment.id} style={[styles.comment,comment.parent_id?styles.reply:null,comment.id===focusedComment?styles.highlight:null]}><Text style={styles.name}>{comment.first_name} {comment.last_name} · {comment.role}</Text>{comment.parent_id&&<Text style={styles.muted}>Reply to comment #{comment.parent_id}</Text>}<Text style={styles.body}>{comment.body}</Text><Text style={styles.muted}>{new Date(comment.created_at).toLocaleString()}</Text>{!comment.parent_id&&<TouchableOpacity disabled={busy} onPress={()=>{setReply(comment.id);submission.current=null;inputRef.current?.focus();}}><Text style={styles.action}>Reply</Text></TouchableOpacity>}</View>)}
    {query.data&&query.data.meta.last_page>1&&<View style={styles.actions}><TouchableOpacity disabled={query.data.meta.current_page<=1} onPress={()=>{setPage(query.data!.meta.current_page-1);setReply(null);submission.current=null;}}><Text style={styles.action}>Previous</Text></TouchableOpacity><Text style={styles.muted}>Page {query.data.meta.current_page}/{query.data.meta.last_page}</Text><TouchableOpacity disabled={query.data.meta.current_page>=query.data.meta.last_page} onPress={()=>{setPage(query.data!.meta.current_page+1);setReply(null);submission.current=null;}}><Text style={styles.action}>Next</Text></TouchableOpacity></View>}
    {reply&&<TouchableOpacity disabled={busy} onPress={()=>{setReply(null);submission.current=null;}}><Text style={styles.action}>Replying to #{reply} · Cancel</Text></TouchableOpacity>}
    <TextInput ref={inputRef} style={styles.input} accessibilityLabel={reply?'Your reply':'Your comment'} placeholder="Write a comment or ask a question…" multiline maxLength={2000} value={body} editable={!busy} onChangeText={text=>{setBody(text);submission.current=null;}}/>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={reply?"Post reply":"Post comment"} style={[styles.submit,(busy||!body.trim()||!summary)&&styles.disabled]} disabled={busy||!body.trim()||!summary} onPress={post}><Text style={styles.submitText}>{busy?'Please wait…':reply?'Post reply':'Post comment'}</Text></TouchableOpacity>
  </View>;
}
const styles=StyleSheet.create({panel:{backgroundColor:'#fff',padding:20,borderRadius:18,marginHorizontal:20,marginBottom:20,gap:12},heading:{fontSize:18,fontWeight:'700',color:'#192c4c'},actions:{flexDirection:'row',flexWrap:'wrap',gap:15,alignItems:'center'},action:{fontSize:13,color:'#245ba5',paddingVertical:10},muted:{fontSize:12,color:'#64748b'},comment:{padding:12,backgroundColor:'#f1f5f9',borderRadius:10,gap:7},reply:{marginLeft:16,borderLeftWidth:2,borderLeftColor:'#cbd5e1'},highlight:{borderWidth:2,borderColor:'#c7a432'},name:{fontSize:13,fontWeight:'600',color:'#192c4c'},body:{fontSize:14,color:'#334155'},input:{borderWidth:1,borderColor:'#cbd5e1',borderRadius:10,padding:12,fontSize:16,color:'#192c4c',minHeight:90,textAlignVertical:'top'},submit:{alignSelf:'flex-start',backgroundColor:'#1b2d4d',paddingVertical:12,paddingHorizontal:18,borderRadius:8},submitText:{color:'#fff',fontWeight:'600'},disabled:{opacity:.5},error:{fontSize:13,color:'#b91c1c'}});
