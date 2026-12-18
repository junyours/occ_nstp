import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, RefreshControl, Alert, StyleSheet } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import { useNotifications } from '../../contexts/NotificationContext';
import type { Notification } from '../../types';

export default function NotificationsScreen({navigation}:any) {
  const {user}=useAuth();
  const {markAsRead,markAllAsRead}=useNotifications();
  const [page,setPage]=useState(1),[busy,setBusy]=useState(false);
  const query=useQuery({queryKey:['notification-page',user?.id,page],queryFn:async({signal})=>(await api.get(`/notifications?page=${page}`,{signal})).data as {data:Notification[];unread_count:number;meta:{last_page:number}},refetchInterval:30000});
  async function open(item?:Notification){if(busy)return;setBusy(true);try{
    if(item){await markAsRead(item.id);if(item.data?.type==='bulletin'&&item.data?.bulletin_id)navigation.navigate('BulletinDetail',{id:item.data.bulletin_id,commentId:item.data.comment_id});}
    else await markAllAsRead();
  }catch(error:any){Alert.alert('Could not update notifications',error?.response?.data?.message||error.message);}finally{setBusy(false);}}
  return <ScrollView style={styles.page} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={query.isFetching} onRefresh={()=>query.refetch()}/> }>
    <View style={styles.row}><TouchableOpacity onPress={()=>navigation.goBack()} accessibilityRole="button"><Text style={styles.link}>‹ Back</Text></TouchableOpacity><Text style={styles.heading}>Notifications</Text><TouchableOpacity disabled={busy} onPress={()=>open()}><Text style={styles.link}>Read all</Text></TouchableOpacity></View>
    <Text style={styles.muted}>{query.data?.unread_count??0} unread · Updates refresh while the app is open</Text>
    {query.error&&<TouchableOpacity onPress={()=>query.refetch()}><Text style={styles.error}>Could not load notifications. Tap to retry.</Text></TouchableOpacity>}
    {!query.isLoading&&!query.error&&!query.data?.data.length&&<Text style={styles.muted}>No notifications yet.</Text>}
    {query.data?.data.map(item=><TouchableOpacity key={item.id} disabled={busy} onPress={()=>open(item)} style={[styles.item,!item.is_read&&styles.unread]} accessibilityRole="button"><Text style={styles.title}>{item.title}</Text><Text style={styles.body}>{item.message}</Text><Text style={styles.muted}>{new Date(item.created_at).toLocaleString()}</Text>{item.data?.type==='bulletin'&&<Text style={styles.link}>View post or reply ›</Text>}</TouchableOpacity>)}
    <View style={styles.row}><TouchableOpacity disabled={page<=1} onPress={()=>setPage(page-1)}><Text style={styles.link}>Newer</Text></TouchableOpacity><Text>Page {page}</Text><TouchableOpacity disabled={!query.data||page>=query.data.meta.last_page} onPress={()=>setPage(page+1)}><Text style={styles.link}>Older</Text></TouchableOpacity></View>
  </ScrollView>;
}
const styles=StyleSheet.create({page:{flex:1,backgroundColor:'#f3f6fa'},content:{padding:20,gap:16},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},heading:{fontSize:20,fontWeight:'700',color:'#192c4c'},link:{fontSize:13,color:'#2257a0',paddingVertical:10},muted:{fontSize:12,color:'#61728b'},item:{backgroundColor:'#fff',borderRadius:12,padding:16,gap:7},unread:{backgroundColor:'#eaf2ff',borderLeftWidth:3,borderLeftColor:'#2b65b4'},title:{fontSize:15,fontWeight:'600',color:'#192c4c'},body:{fontSize:14,color:'#33445e'},error:{color:'#b91c1c',paddingVertical:12}});
