import {useState} from 'react';
import {Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import {Field,SectionTitle,Button,Card,Notice} from '../components/Ui';
import ItemForm from './ItemForm';
import {colors} from '../theme';
import type {FactorySnapshot,Product,Session} from '../types';
export default function ItemsScreen({session,snapshot,onRefresh}:{session:Session;snapshot:FactorySnapshot;onRefresh:()=>Promise<void>}){
 const [query,setQuery]=useState(''),[selected,setSelected]=useState<Product|null|undefined>(undefined);
 const admin=session.realm==='admin',results=snapshot.state.products.filter(p=>(p.code+' '+p.name+' '+p.category).toLowerCase().includes(query.trim().toLowerCase())).slice(0,100);
 if(selected!==undefined)return <ItemForm session={session} snapshot={snapshot} item={selected} onClose={()=>setSelected(undefined)} onSaved={async()=>{await onRefresh();setSelected(undefined)}}/>;
 return <ScrollView testID="items-screen" contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"><SectionTitle title="Item Master" subtitle="Product codes, colours and packing — the same live master used by the factory."/>
  <Field id="items-search-input" label="Find an item" value={query} onChangeText={setQuery} placeholder="Search name, code or category"/>
  {admin?<Button id="items-add-button" title="+ Add product" onPress={()=>setSelected(null)}/>:null}
  <Text testID="items-result-count" style={styles.count}>{results.length} shown · {snapshot.state.products.length} products</Text>
  {results.map((p,index)=><Card key={p.code} id={`item-card-${index}`}><View style={styles.row}><View style={styles.item}><Text testID={`item-code-${index}`} style={styles.code}>{p.code}</Text><Text testID={`item-name-${index}`} style={styles.name}>{p.name}</Text><Text style={styles.detail}>{p.category} · {p.pack} PCS / BDL</Text><Text style={styles.detail}>{p.colors.length} colours {p.stdWeightG?`· ${p.stdWeightG} g/PCS`:''}</Text></View>{admin?<Pressable testID={`item-edit-${index}`} accessibilityLabel={`Edit ${p.code}`} style={styles.edit} onPress={()=>setSelected(p)}><Text style={styles.editText}>Edit</Text></Pressable>:null}</View></Card>)}
  {!results.length?<Notice id="items-empty" message="No items match this search."/>:null}
 </ScrollView>;
}
const styles=StyleSheet.create({page:{padding:20,paddingBottom:40},count:{fontSize:12,fontWeight:'700',color:colors.muted,marginTop:21,marginBottom:13},row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},item:{flex:1,minWidth:0,paddingRight:10},code:{color:colors.accent,fontSize:12,fontWeight:'800',letterSpacing:1},name:{color:colors.ink,fontSize:17,fontWeight:'700',marginTop:5},detail:{fontSize:12,color:colors.muted,marginTop:5},edit:{minWidth:48,minHeight:44,justifyContent:'center',alignItems:'center',backgroundColor:colors.bluePale,borderRadius:10},editText:{fontSize:13,fontWeight:'700',color:colors.ink}});