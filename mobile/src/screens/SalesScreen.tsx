import {useCallback,useEffect,useState} from 'react';
import {ActivityIndicator,ScrollView,StyleSheet,Text,View} from 'react-native';
import {Button,Card,Notice,SectionTitle} from '../components/Ui';
import {apiGet} from '../api';
import {colors} from '../theme';
import type {Session} from '../types';
type SalesData={history?:{ref:string;date:string;bdl:number;grossPaise:number;lines:number}[];records?:{id:string;kind:string;date:string;name?:string;status?:string;totalPaise?:number;distributorId?:string}[];products?:{code:string;name:string;pack:number}[];distributorDetails?:{firm:string;city:string}};
export default function SalesScreen({session}:{session:Session}){
 const [data,setData]=useState<SalesData|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const load=useCallback(async()=>{setLoading(true);try{setData(await apiGet<SalesData>('/sales',session));setError('')}catch(e){setError(e instanceof Error?e.message:'Unable to load sales.')}finally{setLoading(false)}},[session]);
 useEffect(()=>{void load()},[load]);
 const history=data?.history||[],records=data?.records||[],sales=records.filter(r=>['order','sale','retailer','visit','payment'].includes(r.kind)).slice(0,100);
 return <ScrollView testID="sales-screen" contentContainerStyle={styles.page}><SectionTitle title={session.realm==='distributor'?'Distributor sales':'Field sales'} subtitle="Records are limited to the account and distributor you signed in with."/>
  {loading?<ActivityIndicator testID="sales-loading" size="large" color={colors.accent}/>:null}
  {error?<Notice id="sales-error" message={error}/>:null}
  {data?.distributorDetails?<Card id="sales-distributor-details"><Text style={styles.title}>{data.distributorDetails.firm}</Text><Text style={styles.detail}>{data.distributorDetails.city}</Text></Card>:null}
  {session.realm==='distributor'?<><Text testID="sales-product-count" style={styles.count}>{data?.products?.length||0} products available · {history.length} order receipts</Text>{history.map((order,index)=><Card id={`sales-order-${index}`} key={order.ref}><Text style={styles.title}>{order.ref}</Text><Text style={styles.detail}>{order.date} · {order.lines} lines · {order.bdl} BDL</Text><Text style={styles.value}>₹{(order.grossPaise/100).toLocaleString('en-IN')}</Text></Card>)}</>:
   <><Text testID="sales-record-count" style={styles.count}>{sales.length} recent records</Text>{sales.map((record,index)=><Card id={`sales-record-${index}`} key={record.id}><Text style={styles.title}>{record.kind==='retailer'?record.name||'Retailer':record.kind.toUpperCase()}</Text><Text style={styles.detail}>{record.date} {record.status?`· ${record.status}`:''}</Text>{record.totalPaise!=null?<Text style={styles.value}>₹{(record.totalPaise/100).toLocaleString('en-IN')}</Text>:null}</Card>)}</>}
  {!loading&&data&&!(session.realm==='distributor'?history.length:sales.length)?<Notice id="sales-empty" message="No sales records are available for this account yet."/>:null}
  <Button id="sales-refresh" title="Refresh sales" secondary onPress={()=>{void load()}}/>
 </ScrollView>;
}
const styles=StyleSheet.create({page:{padding:20,paddingBottom:45},count:{fontSize:12,color:colors.muted,fontWeight:'700',marginVertical:14},title:{fontSize:17,fontWeight:'800',color:colors.ink},detail:{fontSize:13,color:colors.muted,marginTop:6},value:{fontSize:17,fontWeight:'800',color:colors.green,marginTop:12}});