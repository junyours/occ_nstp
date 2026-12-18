import React, { useEffect, useState } from 'react';
import { View, Text, Image } from 'react-native';
import { profilePhotoUrl } from '../../utils/profilePhoto';

export default function ProfilePhotoAvatar({user,size=44}:{user?:{id?:number;first_name?:string;last_name?:string;profile_photo?:string|null;profile_photo_url?:string|null}|null;size?:number}) {
  const url=profilePhotoUrl(user,process.env.EXPO_PUBLIC_API_URL);
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[url]);
  const initials=`${user?.first_name?.[0]??''}${user?.last_name?.[0]??''}`.toUpperCase()||'U';
  return <View style={{width:size,height:size,borderRadius:size/2,overflow:'hidden',alignItems:'center',justifyContent:'center',backgroundColor:'#f8efc9'}} accessibilityLabel="Profile photo">
    <Text style={{color:'#192c4c',fontWeight:'700',fontSize:Math.max(14,size/3)}}>{initials}</Text>
    {url&&!failed&&<Image source={{uri:url}} style={{position:'absolute',width:size,height:size}} resizeMode="cover" onError={()=>setFailed(true)}/>}
  </View>;
}
