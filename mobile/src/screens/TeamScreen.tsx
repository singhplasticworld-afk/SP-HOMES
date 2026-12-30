import {useState} from 'react';
import {ScrollView,StyleSheet,Text,View} from 'react-native';
import {Button,Card,Field,Notice,SectionTitle} from '../components/Ui';
import {apiPost} from '../api';
import {colors} from '../theme';
import type {Employee,FactorySnapshot,Session} from '../types';
export default function TeamScreen({session,snapshot,onRefresh}:{session:Session;snapshot:FactorySnapshot;onRefresh:()=>Promise<void>}){
 const employees=snapshot.state.attendanceEmployees||[],[editing,setEditing]=useState<Employee|null>(null),[originalId,setOriginalId]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const admin=session.realm==='admin';
 const update=(key:keyof Employee,value:string|boolean)=>setEditing(e=>e?{...e,[key]:value}:e);
 const save=async()=>{if(!editing)return;const nextId=editing.id.trim().toUpperCase();
  if(originalId===null&&employees.some(e=>e.id===nextId)){setError('This employee ID already exists. Choose a different ID.');return}
  if(originalId!==null&&nextId!==originalId){setError('Existing employee IDs cannot change.');return}
  setBusy(true);setError('');try{await apiPost('/state',{type:'attendanceEmployee',revision:snapshot.revision,...editing,id:nextId},session);await onRefresh();setEditing(null);setOriginalId(null);setMessage('Employee saved.')}catch(e){setError(e instanceof Error?e.message:'Unable to save employee.')}finally{setBusy(false)}};
 return <ScrollView testID="team-screen" contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"><SectionTitle title="Production team" subtitle="Employees used by the existing attendance system. Admin can add or edit team members."/>
  {admin&&!editing?<Button id="team-add-employee" title="+ Add employee" onPress={()=>{setOriginalId(null);setEditing({id:'',name:'',team:'Production',active:true});setError('');setMessage('')}}/>:null}
  {editing?<Card id="team-editor"><Text style={styles.title}>{originalId!==null?'Edit employee':'New employee'}</Text>
   <Field id="team-id-input" label="Employee ID" value={editing.id} onChangeText={originalId!==null?()=>{}:v=>{update('id',v);setError('')}} placeholder="e.g. PROD001"/>
   {originalId!==null?<Text style={styles.detail}>ID is fixed so past attendance stays linked.</Text>:null}
   <Field id="team-name-input" label="Name" value={editing.name} onChangeText={v=>update('name',v)} placeholder="Full name"/>
   <Field id="team-line-input" label="Team / line" value={editing.team} onChangeText={v=>update('team',v)} placeholder="Production"/>
   <Button id="team-status-toggle" title={editing.active?'Active employee · tap to deactivate':'Inactive employee · tap to activate'} secondary onPress={()=>update('active',!editing.active)}/>
   {error?<Notice id="team-save-error" message={error}/>:null}
   <Button id="team-save-button" title="Save employee" busy={busy} disabled={!editing.id.trim()||!editing.name.trim()} onPress={()=>{void save()}}/>
   <Button id="team-cancel-button" title="Cancel" secondary onPress={()=>{setEditing(null);setOriginalId(null);setError('')}}/>
  </Card>:null}
  {message?<Notice id="team-success" message={message}/>:null}
  <Text testID="team-count" style={styles.count}>{employees.length} team members</Text>
  {employees.map((person,index)=><Card key={person.id} id={`team-member-${index}`}><View style={styles.row}><View style={styles.info}><Text style={styles.name}>{person.name}</Text><Text style={styles.detail}>{person.id} · {person.team||'No team'}</Text><Text style={[styles.status,{color:person.active?colors.green:colors.muted}]}>{person.active?'Active':'Inactive'}</Text></View>{admin?<View style={styles.edit}><Button id={`team-edit-${index}`} title="Edit" secondary onPress={()=>{setOriginalId(person.id);setEditing({...person});setError('');setMessage('')}}/></View>:null}</View></Card>)}
  {!employees.length?<Notice id="team-empty" message="No production employees yet. Add the first employee to begin attendance."/>:null}
 </ScrollView>;
}
const styles=StyleSheet.create({page:{padding:20,paddingBottom:40},title:{fontSize:19,fontWeight:'800',color:colors.ink,marginBottom:16},count:{fontSize:12,fontWeight:'700',color:colors.muted,marginVertical:18},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},info:{flex:1,minWidth:0},name:{fontSize:16,fontWeight:'800',color:colors.ink},detail:{fontSize:13,color:colors.muted,marginTop:5},status:{fontSize:12,fontWeight:'700',marginTop:9},edit:{minWidth:62}});