import {useState} from 'react';
import {ActivityIndicator,ScrollView,StyleSheet,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {Button,Card,Notice,SectionTitle} from '../components/Ui';
import {colors} from '../theme';
import type {FactorySnapshot,Session} from '../types';
const card=(id:string,label:string,value:number,icon:React.ComponentProps<typeof Ionicons>['name'])=><View testID={id} style={styles.metric}><Ionicons name={icon} size={20} color={colors.accent}/><Text style={styles.metricValue}>{value.toLocaleString()}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
export default function HomeScreen({session,snapshot,onOpen,onRefresh}:{session:Session;snapshot:FactorySnapshot|null;onOpen:(tab:string)=>void;onRefresh:()=>Promise<void>}){
 const [refreshing,setRefreshing]=useState(false),[error,setError]=useState('');
 const reload=async()=>{setRefreshing(true);setError('');try{await onRefresh()}catch(e){setError(e instanceof Error?e.message:'Unable to refresh factory records.')}finally{setRefreshing(false)}};
 const factory=session.realm==='admin'||session.realm==='staff',state=snapshot?.state;
 if(factory&&!snapshot)return <View testID="home-live-loading" style={styles.loading}><ActivityIndicator color={colors.accent} size="large"/><Text style={styles.cardBody}>Loading factory records…</Text></View>;
 const employeeCount=state?.attendanceEmployees?.filter(e=>e.active).length||0;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const marked=state?.attendanceRecords?.filter(r=>r.date===today).length||0;
 return <ScrollView testID="home-screen" contentContainerStyle={styles.page}>
  <SectionTitle title="Good to see you." subtitle={factory?'Your factory, at a glance. Live data from SP HOMES.':'Your existing sales account is connected. Open Sales for your records.'}/>
  {factory?<><View style={styles.grid}>{card('home-items-count','Products',state?.products.length||0,'cube-outline')}{card('home-orders-count','Order lines',state?.orders.length||0,'receipt-outline')}{card('home-stock-count','Stock lines',state?.stock.length||0,'layers-outline')}{card('home-attendance-count','Marked today',marked,'calendar-outline')}</View>
   {(session.realm==='admin'||session.account.role==='Production')?<Card id="home-team-card"><Text style={styles.cardTitle}>Today’s production team</Text><Text style={styles.cardBody}>{marked} of {employeeCount} active employees marked for {today}.</Text><Button id="home-attendance-link" title="Open attendance" onPress={()=>onOpen('attendance')} secondary/></Card>:null}
   <Card id="home-items-card"><Text style={styles.cardTitle}>Item Master</Text><Text style={styles.cardBody}>Find product codes, colours and packing sizes from the current master.</Text><Button id="home-items-link" title="Browse items" onPress={()=>onOpen('items')} secondary/></Card>
   {error?<Notice id="home-refresh-error" message={error+' · Check your connection and retry.'}/>:null}
   <Button id="home-refresh-button" title="Refresh live data" onPress={()=>{void reload()}} busy={refreshing} secondary/>
  </>:<Card id="home-sales-card"><Ionicons name="people-outline" size={28} color={colors.accent}/><Text style={[styles.cardTitle,{marginTop:14}]}>Your sales workspace</Text><Text style={styles.cardBody}>Only records allowed for your account are shown.</Text><Button id="home-sales-link" title="Open sales" onPress={()=>onOpen('sales')}/></Card>}
 </ScrollView>;
}
const styles=StyleSheet.create({page:{padding:20,paddingBottom:35},loading:{flex:1,alignItems:'center',justifyContent:'center'},grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',marginBottom:15},metric:{width:'48%',minHeight:124,padding:15,borderRadius:17,backgroundColor:colors.white,borderWidth:1,borderColor:colors.border,marginBottom:12},metricValue:{fontSize:27,fontWeight:'800',color:colors.ink,marginTop:5},metricLabel:{fontSize:12,color:colors.muted,marginTop:2},cardTitle:{fontSize:18,fontWeight:'800',color:colors.ink},cardBody:{fontSize:14,color:colors.muted,lineHeight:21,marginTop:8}});