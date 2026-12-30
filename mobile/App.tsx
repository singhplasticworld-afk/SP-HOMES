import {useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Animated,KeyboardAvoidingView,Platform,Pressable,StyleSheet,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import {StatusBar} from 'expo-status-bar';
import LoginScreen from './src/screens/LoginScreen';
import HomeScreen from './src/screens/HomeScreen';
import ItemsScreen from './src/screens/ItemsScreen';
import TeamScreen from './src/screens/TeamScreen';
import AttendanceScreen from './src/screens/AttendanceScreen';
import ProcessScreen from './src/screens/ProcessScreen';
import SalesScreen from './src/screens/SalesScreen';
import {ApiError,apiGet,apiPost,onSessionExpired} from './src/api';
import {loadSession,saveSession} from './src/session';
import {colors} from './src/theme';
import type {FactorySnapshot,Session} from './src/types';

type Tab={key:string;label:string;icon:React.ComponentProps<typeof Ionicons>['name']};
const tabsFor=(s:Session):Tab[]=>s.realm==='admin'?[
 {key:'home',label:'Home',icon:'grid-outline'},{key:'items',label:'Items',icon:'cube-outline'},{key:'team',label:'Team',icon:'people-outline'},{key:'attendance',label:'Attendance',icon:'calendar-outline'},{key:'process',label:'Process',icon:'camera-outline'}
]:s.realm==='staff'?s.account.role==='Production'?[
 {key:'home',label:'Home',icon:'grid-outline'},{key:'items',label:'Items',icon:'cube-outline'},{key:'attendance',label:'Attendance',icon:'calendar-outline'},{key:'process',label:'Process',icon:'camera-outline'}
]:[{key:'home',label:'Home',icon:'grid-outline'},{key:'items',label:'Items',icon:'cube-outline'}]:[
 {key:'home',label:'Home',icon:'grid-outline'},{key:'sales',label:'Sales',icon:'receipt-outline'}
];
const displayName=(s:Session)=>s.realm==='admin'?'Administrator':s.realm==='staff'?s.account.role:s.realm==='distributor'?s.account.firm:s.account.name;

export default function App(){
 const [session,setSession]=useState<Session|null>(null),[snapshot,setSnapshot]=useState<FactorySnapshot|null>(null),[tab,setTab]=useState('home'),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const fade=useRef(new Animated.Value(1)).current,sessionRef=useRef<Session|null>(null);
 const refresh=useCallback(async(s:Session)=>{if(s.realm!=='admin'&&s.realm!=='staff')return;const data=await apiGet<FactorySnapshot>('/state',s);if(sessionRef.current?.token===s.token)setSnapshot(data)},[]);
 useEffect(()=>onSessionExpired(token=>{if(sessionRef.current?.token!==token)return;sessionRef.current=null;setSnapshot(null);setSession(null);setError('Session expired. Sign in again.');void saveSession(null)}),[]);
 useEffect(()=>{let live=true;(async()=>{const stored=await loadSession();if(stored){try{
  const result=await apiGet<{account:Session['account']}>('/auth',stored);
  if(live){const current={...stored,account:result.account};sessionRef.current=current;setSession(current);try{await refresh(current)}catch(e){if(live&&sessionRef.current?.token===current.token)setError(e instanceof Error?e.message:'Unable to load factory records.')}}
 }catch(e){if(e instanceof ApiError&&e.status===401)await saveSession(null);if(live)setError(e instanceof ApiError&&e.status===401?'Session expired. Sign in again.':'Cannot reconnect yet. Check your connection and sign in again.')}}if(live)setLoading(false)})();return()=>{live=false}},[refresh]);
 const signIn=async(s:Session)=>{sessionRef.current=s;setSession(s);setSnapshot(null);setTab('home');setError('');await saveSession(s);try{await refresh(s)}catch(e){if(sessionRef.current?.token===s.token)setError(e instanceof Error?e.message:'Unable to load factory records.')}};
 const signOut=async()=>{setBusy(true);try{if(session)await apiPost('/auth',{action:'logout'},session)}catch{/* Local sign-out always clears the device. */}finally{sessionRef.current=null;await saveSession(null);setSnapshot(null);setSession(null);setError('');setTab('home');setBusy(false)}};
 const selectTab=(key:string)=>{setTab(key);fade.setValue(0);Animated.timing(fade,{toValue:1,duration:220,useNativeDriver:true}).start();if(session&&(session.realm==='admin'||session.realm==='staff'))refresh(session).catch(e=>{if(sessionRef.current?.token===session.token)setError(e.message)})};
 if(loading)return <SafeAreaView style={styles.center}><ActivityIndicator testID="session-loading-indicator" size="large" color={colors.accent}/><Text style={styles.loading}>Opening SP HOMES…</Text></SafeAreaView>;
 if(!session)return <SafeAreaView style={styles.loginSafe}><LoginScreen onSuccess={signIn} initialError={error}/></SafeAreaView>;
 const tabs=tabsFor(session),factory=session.realm==='admin'||session.realm==='staff';
 return <SafeAreaView style={styles.safe} testID="mobile-app-shell"><StatusBar style="dark"/>
  <View style={styles.header} testID="mobile-header"><View><Text style={styles.eyebrow} testID="app-brand">SP HOMES / 360°</Text><Text style={styles.welcome} testID="signed-in-name">{displayName(session)}</Text></View><Pressable testID="sign-out-button" onPress={signOut} disabled={busy} style={({pressed})=>[styles.signOut,pressed&&styles.pressed]} accessibilityLabel="Sign out"><Ionicons name="log-out-outline" size={22} color={colors.ink}/></Pressable></View>
  {error?<Pressable testID="sync-error" onPress={()=>{setError('');if(factory)refresh(session).catch(e=>setError(e.message))}} style={styles.error}><Text style={styles.errorText}>{error} · Tap to retry</Text></Pressable>:null}
  <KeyboardAvoidingView style={styles.content} behavior={Platform.OS==='ios'?'padding':undefined} keyboardVerticalOffset={8}><Animated.View style={[styles.content,{opacity:fade}]}>
   {tab==='home'?<HomeScreen session={session} snapshot={snapshot} onOpen={selectTab} onRefresh={()=>factory?refresh(session):Promise.resolve()}/>:
    tab==='items'&&snapshot?<ItemsScreen session={session} snapshot={snapshot} onRefresh={()=>refresh(session)}/>:
    tab==='team'&&snapshot?<TeamScreen session={session} snapshot={snapshot} onRefresh={()=>refresh(session)}/>:
    tab==='attendance'&&snapshot?<AttendanceScreen session={session} snapshot={snapshot} onRefresh={()=>refresh(session)}/>:
    tab==='process'?<ProcessScreen session={session} products={snapshot?.state.products||[]}/>:
    tab==='sales'?<SalesScreen session={session}/>:
    <View style={styles.center}><ActivityIndicator testID="screen-loading-indicator" color={colors.accent}/></View>}
  </Animated.View></KeyboardAvoidingView>
  <View style={styles.nav} testID="role-navigation">{tabs.map(item=><Pressable key={item.key} testID={`tab-${item.key}`} accessibilityRole="tab" accessibilityState={{selected:tab===item.key}} onPress={()=>selectTab(item.key)} style={({pressed})=>[styles.navItem,tab===item.key&&styles.navActive,pressed&&styles.pressed]}><Ionicons name={item.icon} color={tab===item.key?colors.accent:colors.muted} size={22}/><Text style={[styles.navLabel,tab===item.key&&styles.navLabelActive]} numberOfLines={1}>{item.label}</Text></Pressable>)}</View>
 </SafeAreaView>;
}
const styles=StyleSheet.create({safe:{flex:1,backgroundColor:colors.paper},loginSafe:{flex:1,backgroundColor:colors.ink},center:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:colors.paper},loading:{marginTop:16,color:colors.muted},content:{flex:1},header:{height:76,paddingHorizontal:22,flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderBottomWidth:1,borderBottomColor:colors.border,backgroundColor:colors.white},eyebrow:{fontSize:11,letterSpacing:2,fontWeight:'800',color:colors.accent},welcome:{fontSize:22,fontWeight:'700',color:colors.ink,marginTop:4},signOut:{width:46,height:46,alignItems:'center',justifyContent:'center',borderRadius:14,backgroundColor:colors.paper},pressed:{opacity:.55},error:{marginHorizontal:16,marginTop:10,padding:12,backgroundColor:colors.errorBg,borderRadius:12},errorText:{color:colors.error,fontSize:13},nav:{backgroundColor:colors.white,borderTopWidth:1,borderTopColor:colors.border,flexDirection:'row',paddingBottom:Platform.OS==='ios'?12:6,paddingTop:6,paddingHorizontal:6},navItem:{flex:1,minWidth:0,height:52,borderRadius:13,alignItems:'center',justifyContent:'center',gap:3},navActive:{backgroundColor:colors.accentPale},navLabel:{fontSize:10,fontWeight:'600',color:colors.muted},navLabelActive:{color:colors.accent}});