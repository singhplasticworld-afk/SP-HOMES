import {useState} from 'react';
import {ScrollView,StyleSheet,Text,View,Pressable} from 'react-native';
import {Button,Field,Notice,SectionTitle} from '../components/Ui';
import {apiPost,endpoint} from '../api';
import {uploadForm,type UploadFile} from '../utils/upload';
import {choosePhoto} from '../utils/photos';
import {colors} from '../theme';
import type {FactorySnapshot,Product,Session} from '../types';
export default function ItemForm({session,snapshot,item,onClose,onSaved}:{session:Session;snapshot:FactorySnapshot;item:Product|null;onClose:()=>void;onSaved:()=>Promise<void>}){
 const [code,setCode]=useState(item?.code||''),[name,setName]=useState(item?.name||''),[category,setCategory]=useState(item?.category||''),[pack,setPack]=useState(String(item?.pack||'')),[minimum,setMinimum]=useState(String(item?.minBdl||0)),[weight,setWeight]=useState(String(item?.stdWeightG||'')),[rate,setRate]=useState(String(item?.dealerRate||'')),[colorQuery,setColorQuery]=useState(''),[selectedColors,setColors]=useState(item?.colors||[]),[photo,setPhoto]=useState<UploadFile|null>(null),[uploadedId,setUploadedId]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const pick=async(camera:boolean)=>{try{const image=await choosePhoto(camera);if(image){setPhoto(image);setUploadedId(null)}}catch(e){setError(e instanceof Error?e.message:'Unable to open photos.')}};
 const save=async()=>{setBusy(true);setError('');try{
  if(!Number.isSafeInteger(Number(pack))||Number(pack)<=0||!Number.isSafeInteger(Number(minimum))||Number(minimum)<0)throw Error('Enter a valid bundle size and minimum.');
  if(rate&&(!Number.isFinite(Number(rate))||Number(rate)<=0))throw Error('Enter a valid dealer rate.');
  const data:Record<string,unknown>={type:'product',revision:snapshot.revision,editing:!!item,code:code.trim().toUpperCase(),name:name.trim(),category:category.trim(),pack:Number(pack),minBdl:Number(minimum),colors:selectedColors,stdWeightG:weight.trim(),dealerRate:rate.trim(),...(item?{}:{colorApplicabilityConfirmed:true})};
  let photoId=uploadedId;
  if(photo&&!photoId){const res=await uploadForm(endpoint('/product-photos'),{headers:{Authorization:`Bearer ${session.token}`,'X-SP-Mobile-Realm':session.realm},files:{file:photo}});const uploaded=await res.json();if(!res.ok)throw Error(uploaded.error||'Photo upload failed.');photoId=uploaded.id;setUploadedId(photoId)}
  if(photoId)data.photoId=photoId;
  await apiPost('/state',data,session);await onSaved();
 }catch(e){setError(e instanceof Error?e.message:'Unable to save product.')}finally{setBusy(false)}};
 return <ScrollView testID="item-form-screen" contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"><SectionTitle title={item?'Edit item':'New item'} subtitle="Changes use the existing Product Master rules and save to the live factory state."/>
  <Field id="item-form-code" label="Item code" value={code} onChangeText={item?()=>{}:setCode} placeholder="e.g. C310"/>
  {item?<Text style={styles.hint}>Item codes cannot be changed after creation.</Text>:null}
  <Field id="item-form-name" label="Product name" value={name} onChangeText={setName} placeholder="Enter product name"/>
  <Field id="item-form-category" label="Category" value={category} onChangeText={setCategory} placeholder="Enter category"/>
  <Field id="item-form-pack" label="PCS per bundle" value={pack} onChangeText={setPack} keyboardType="number-pad"/>
  <Field id="item-form-rate" label="Dealer rate (₹, GST inclusive)" value={rate} onChangeText={setRate} keyboardType="decimal-pad"/>
  <Field id="item-form-minimum" label="Minimum stock (BDL)" value={minimum} onChangeText={setMinimum} keyboardType="number-pad"/>
  <Field id="item-form-weight" label="Standard weight (g / PCS)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad"/>
  <Field id="item-color-search" label={`Available colours · ${selectedColors.length} selected`} value={colorQuery} onChangeText={setColorQuery} placeholder="Search by any part of the colour"/>
  <View style={styles.colors}>{snapshot.state.colors.filter(color=>color.toLowerCase().includes(colorQuery.toLowerCase())).filter((color,index)=>colorQuery.trim()||selectedColors.includes(color)||index<12).slice(0,24).map(color=><Pressable key={color} testID={`item-color-${snapshot.state.colors.indexOf(color)}`} onPress={()=>setColors(selectedColors.includes(color)?selectedColors.filter(x=>x!==color):[...selectedColors,color])} style={({pressed})=>[styles.chip,selectedColors.includes(color)&&styles.selected,pressed&&styles.pressed]}><Text style={[styles.chipText,selectedColors.includes(color)&&styles.selectedText]}>{color}</Text></Pressable>)}</View>
  <Text style={styles.label}>Main photo (optional)</Text><Text testID="item-photo-status" style={styles.hint}>{uploadedId?'Photo uploaded. Retry Save to attach without uploading again.':photo?'New photo selected':item?.photoId?'Current photo will be kept':'No photo selected'}</Text>
  <View style={styles.row}><View style={styles.half}><Button id="item-camera-button" title="Take photo" secondary disabled={!!uploadedId} onPress={()=>{void pick(true)}}/></View><View style={styles.half}><Button id="item-library-button" title="Choose photo" secondary disabled={!!uploadedId} onPress={()=>{void pick(false)}}/></View></View>
  {error?<Notice id="item-form-error" message={error}/>:null}
  <Button id="item-form-save" title={item?'Save changes':'Add item'} busy={busy} disabled={!code.trim()||!name.trim()||!category.trim()||!pack||!selectedColors.length} onPress={()=>{void save()}}/>
  <Button id="item-form-cancel" title={uploadedId?'Retry save to attach photo':'Cancel'} disabled={!!uploadedId} secondary onPress={onClose}/>
 </ScrollView>;
}
const styles=StyleSheet.create({page:{padding:20,paddingBottom:50},label:{fontSize:12,fontWeight:'700',color:colors.ink,marginTop:10,marginBottom:8},colors:{flexDirection:'row',flexWrap:'wrap',gap:8,marginBottom:18},chip:{minHeight:44,borderRadius:11,borderWidth:1,borderColor:colors.border,paddingHorizontal:12,justifyContent:'center',backgroundColor:colors.white},selected:{borderColor:colors.accent,backgroundColor:colors.accentPale},chipText:{color:colors.ink,fontSize:12},selectedText:{color:colors.accent,fontWeight:'700'},pressed:{opacity:.5},hint:{fontSize:13,color:colors.muted,marginBottom:5},row:{flexDirection:'row',gap:10},half:{flex:1}});