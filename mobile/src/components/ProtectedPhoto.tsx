import {useEffect,useState} from 'react';
import {Image,Platform,StyleSheet,Text,View} from 'react-native';
import {endpoint} from '../api';
import {colors} from '../theme';
import type {Session} from '../types';
export default function ProtectedPhoto({id,path,session}:{id:string;path:string;session:Session}){
 const [webUri,setWebUri]=useState<string|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{if(Platform.OS!=='web')return;let active=true,objectUrl:string|undefined;
  fetch(endpoint(path),{credentials:'omit',headers:{Authorization:`Bearer ${session.token}`,'X-SP-Mobile-Realm':session.realm}})
   .then(async res=>{if(!res.ok)throw Error('Photo unavailable.');return res.blob()})
   .then(blob=>{if(active){objectUrl=URL.createObjectURL(blob);setWebUri(objectUrl)}}).catch(()=>{if(active)setFailed(true)});
  return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[path,session.token,session.realm]);
 if(Platform.OS==='web'&&!webUri)return <View testID={`${id}-${failed?'error':'loading'}`} style={styles.frame}><Text style={styles.waiting}>{failed?'Photo unavailable':'Loading photo…'}</Text></View>;
 return <Image testID={id} source={Platform.OS==='web'?{uri:webUri!}:{uri:endpoint(path),headers:{Authorization:`Bearer ${session.token}`,'X-SP-Mobile-Realm':session.realm}}} style={styles.frame} resizeMode="cover"/>;
}
const styles=StyleSheet.create({frame:{width:90,height:90,borderRadius:9,marginTop:13,backgroundColor:colors.paper,alignItems:'center',justifyContent:'center'},waiting:{fontSize:11,color:colors.muted,textAlign:'center'}});