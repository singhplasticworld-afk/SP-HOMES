import {useCallback,useEffect,useRef,useState} from 'react';
import {Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import {Button,Card,Field,Notice,SectionTitle} from '../components/Ui';
import {apiGet,endpoint} from '../api';
import {choosePhoto} from '../utils/photos';
import {uploadForm,type UploadFile} from '../utils/upload';
import ProtectedPhoto from '../components/ProtectedPhoto';
import {colors} from '../theme';
import type {PLCRecord,Product,Session} from '../types';
type Kind='record'|'standard';
type Draft={photos:(UploadFile|null)[];code:string;query:string;productWeight:string;runnerWeight:string;cycle:string;rejected:string;lumps:string};
const empty=():Draft=>({photos:[null,null,null,null,null],code:'',query:'',productWeight:'',runnerWeight:'',cycle:'',rejected:'',lumps:''});
const pages=['Injection','Clamp','Temp','Ejector','Optional'];
export default function ProcessScreen({session,products}:{session:Session;products:Product[]}){
 const [kind,setKind]=useState<Kind>('record'),[drafts,setDrafts]=useState<Record<Kind,Draft>>({record:empty(),standard:empty()}),[records,setRecords]=useState<PLCRecord[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const requestId=useRef(0),kindRef=useRef(kind);kindRef.current=kind;
 const draft=drafts[kind];
 const patch=(values:Partial<Draft>,target:Kind=kind)=>setDrafts(current=>({...current,[target]:{...current[target],...values}}));
 const load=useCallback(async(k:Kind)=>{const id=++requestId.current;try{const data=await apiGet<{records:PLCRecord[]}>(`/plc-records?kind=${k}`,session);if(id===requestId.current&&k===kindRef.current){setRecords(data.records);setError('')}}catch(e){if(id===requestId.current&&k===kindRef.current)setError(e instanceof Error?e.message:'Unable to load records.')}},[session]);
 useEffect(()=>{void load(kind);return()=>{requestId.current++}},[kind,load]);
 const switchKind=(next:Kind)=>{if(next===kind)return;setRecords([]);setError('');setMessage('');setKind(next)};
 const pick=async(index:number,camera:boolean)=>{const target=kind;try{const image=await choosePhoto(camera);if(image)setDrafts(current=>({...current,[target]:{...current[target],photos:current[target].photos.map((photo,i)=>i===index?image:photo)}}))}catch(e){setError(e instanceof Error?e.message:'Unable to open camera.')}};
 const save=async()=>{if(busy)return;setBusy(true);setError('');setMessage('');const target=kind,current=drafts[target];try{
  const selected=current.photos.flatMap((photo,i)=>photo?[{photo,index:i+1}]:[]);
  if(!selected.length)throw Error('Capture at least one process screen photo.');
  if(target==='standard'&&(!current.code||!current.productWeight||!current.runnerWeight||!current.cycle))throw Error('Choose an item and enter all three standard values.');
  const fields:Record<string,string>={kind:target,code:current.code,pageNumbers:selected.map(p=>p.index).join(',')};
  if(target==='standard')Object.assign(fields,{standardProductWeightG:current.productWeight,standardRunnerWeightG:current.runnerWeight,standardCycleSec:current.cycle});
  else Object.assign(fields,{productWeightG:current.productWeight,runnerWeightKg:current.runnerWeight,lumpsWeightKg:current.lumps,rejectedPcs:current.rejected});
  const response=await uploadForm(endpoint('/plc-records'),{headers:{Authorization:`Bearer ${session.token}`,'X-SP-Mobile-Realm':session.realm},fields,files:{file:selected.map(p=>p.photo)}});
  const data=await response.json();if(!response.ok)throw Error(data.error||'Photo upload failed.');
  if(data.warning){const saved=new Set<number>(data.record?.pageNumbers||[]);patch({photos:current.photos.map((photo,i)=>saved.has(i+1)?null:photo)},target);setMessage(data.warning)}
  else{setDrafts(prev=>({...prev,[target]:empty()}));setMessage(`${target==='standard'?'Process standard':'Process record'} saved.`)}
  await load(target);
 }catch(e){setError(e instanceof Error?e.message:'Unable to save process photos.')}finally{setBusy(false)}};
 const matches=products.filter(p=>(p.code+' '+p.name).toLowerCase().includes(draft.query.toLowerCase())).slice(0,12);
 return <ScrollView testID="process-screen" contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"><SectionTitle title="Process" subtitle="Photograph machine screens directly. No PLC registration or manual setpoint entry."/>
  <View style={styles.tabs}><Pressable testID="process-record-tab" onPress={()=>switchKind('record')} style={[styles.tab,kind==='record'&&styles.activeTab]}><Text style={styles.tabText}>Records</Text></Pressable>{session.realm==='admin'?<Pressable testID="process-standard-tab" onPress={()=>switchKind('standard')} style={[styles.tab,kind==='standard'&&styles.activeTab]}><Text style={styles.tabText}>Standards</Text></Pressable>:null}</View>
  <Card id="process-capture-card"><Text style={styles.heading}>{kind==='standard'?'New photo standard':'New process record'}</Text><Text style={styles.intro}>Upload 1–5 named PLC screen pages. Each tab keeps its own unfinished capture.</Text>
   {pages.map((label,index)=><View key={label} style={styles.pageRow}><View style={styles.pageInfo}><Text style={styles.pageName}>{index+1}. {label.toUpperCase()} PAGE</Text><Text testID={`process-photo-${index+1}-status`} style={styles.photoStatus}>{draft.photos[index]?'Photo ready':'No photo'}</Text></View><Pressable testID={`process-camera-${index+1}`} accessibilityLabel={`Take ${label} photo`} onPress={()=>{void pick(index,true)}} style={styles.photoButton}><Text style={styles.photoButtonText}>Camera</Text></Pressable><Pressable testID={`process-library-${index+1}`} accessibilityLabel={`Choose ${label} photo`} onPress={()=>{void pick(index,false)}} style={styles.photoButton}><Text style={styles.photoButtonText}>Files</Text></Pressable></View>)}
   <Field id="process-item-search" label={kind==='standard'?'Item (required)':'Item (optional)'} value={draft.query} onChangeText={v=>patch({query:v})} placeholder="Search code or name"/>
   {draft.code?<Text testID="process-selected-item" style={styles.selectedItem}>Selected: {draft.code} · {products.find(p=>p.code===draft.code)?.name}</Text>:null}
   {draft.query.trim()?<View style={styles.matches}>{matches.map((p,i)=><Pressable key={p.code} testID={`process-item-option-${i}`} onPress={()=>patch({code:p.code,query:''})} style={styles.match}><Text style={styles.matchText}>{p.code} · {p.name}</Text></Pressable>)}</View>:null}
   {kind==='record'?<><Field id="process-product-weight" label="Product weight (g / PCS, optional)" value={draft.productWeight} onChangeText={v=>patch({productWeight:v})} keyboardType="decimal-pad"/><Field id="process-rejected-pcs" label="Rejected PCS (optional)" value={draft.rejected} onChangeText={v=>patch({rejected:v})} keyboardType="number-pad"/><Field id="process-runner-weight" label="Total runner weight (kg, optional)" value={draft.runnerWeight} onChangeText={v=>patch({runnerWeight:v})} keyboardType="decimal-pad"/><Field id="process-lumps-weight" label="Total lumps generated (kg, optional)" value={draft.lumps} onChangeText={v=>patch({lumps:v})} keyboardType="decimal-pad"/></>:
    <><Field id="standard-product-weight" label="Product weight (g / PCS)" value={draft.productWeight} onChangeText={v=>patch({productWeight:v})} keyboardType="decimal-pad"/><Field id="standard-runner-weight" label="Runner weight (g / cycle)" value={draft.runnerWeight} onChangeText={v=>patch({runnerWeight:v})} keyboardType="decimal-pad"/><Field id="standard-cycle-time" label="Cycle time (seconds)" value={draft.cycle} onChangeText={v=>patch({cycle:v})} keyboardType="decimal-pad"/></>}
   {error?<Notice id="process-error" message={error}/>:null}{message?<Notice id="process-success" message={message}/>:null}
   <Button id="process-save-button" title={kind==='standard'?'Save process standard':'Save process record'} onPress={()=>{void save()}} busy={busy}/>
  </Card><Text testID="process-record-count" style={styles.count}>{records.length} recent {kind==='standard'?'standards':'records'}</Text>
  {records.map((record,index)=><Card key={record.id} id={`process-record-${index}`}><Text style={styles.recordTitle}>{record.productName||record.code||'PLC screen photos'}</Text><Text style={styles.recordDetail}>{record.createdAt.slice(0,16).replace('T',' ')} · {record.createdBy}</Text><Text style={styles.recordDetail}>{record.pageCount} page{record.pageCount===1?'':'s'} · {record.pageNumbers.map(n=>pages[n-1]).join(', ')}</Text>
   {record.standard?<Text testID={`process-standard-values-${index}`} style={styles.recordDetail}>Product {record.standard.productWeightG} g · Runner {record.standard.runnerWeightG} g · Cycle {record.standard.cycleSec} s</Text>:null}
   {record.metrics?.rejectedWeightG!=null?<Text testID={`process-rejection-${index}`} style={styles.recordDetail}>Rejected weight: {record.metrics.rejectedWeightG} g</Text>:null}
   {record.pageCount>0?<ProtectedPhoto id={`process-image-${index}`} path={`/plc-records/${record.id}/photo/0`} session={session}/>:null}
  </Card>)}
  {!records.length?<Notice id="process-empty" message="No records yet. Capture a PLC screen when ready."/>:null}
 </ScrollView>;
}
const styles=StyleSheet.create({page:{padding:20,paddingBottom:50},tabs:{flexDirection:'row',gap:9,marginBottom:18},tab:{minHeight:44,justifyContent:'center',paddingHorizontal:20,backgroundColor:colors.white,borderRadius:11,borderWidth:1,borderColor:colors.border},activeTab:{borderColor:colors.accent,backgroundColor:colors.accentPale},tabText:{fontSize:13,fontWeight:'700',color:colors.ink},heading:{fontSize:19,fontWeight:'800',color:colors.ink},intro:{fontSize:13,color:colors.muted,marginTop:5,marginBottom:14},pageRow:{flexDirection:'row',alignItems:'center',gap:5,minHeight:67,borderBottomWidth:1,borderBottomColor:colors.border},pageInfo:{flex:1,minWidth:0},pageName:{fontSize:11,fontWeight:'800',color:colors.ink},photoStatus:{fontSize:11,color:colors.muted,marginTop:4},photoButton:{minWidth:54,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:8,backgroundColor:colors.bluePale},photoButtonText:{fontSize:11,color:colors.ink,fontWeight:'700'},selectedItem:{fontSize:13,fontWeight:'700',color:colors.green,marginBottom:12},matches:{backgroundColor:colors.white,borderColor:colors.border,borderWidth:1,borderRadius:10,marginTop:-12,marginBottom:14,maxHeight:260},match:{minHeight:44,justifyContent:'center',paddingHorizontal:13,borderBottomWidth:1,borderBottomColor:colors.border},matchText:{fontSize:13,color:colors.ink},count:{fontSize:12,color:colors.muted,fontWeight:'700',marginBottom:12},recordTitle:{fontSize:16,fontWeight:'800',color:colors.ink},recordDetail:{fontSize:12,color:colors.muted,marginTop:6}});