// Disposable Worker entry exercises actual metadata services, NOT image storage or a public route.
import {plcRecordedMetrics,plcStandardValues,updatePLCPages,plcRecord,publicPLCRecord} from '../lib/plc-photo-records';
import {photoErrorResponse} from '../lib/product-photo-storage';
export default {async fetch(req:Request){
 try{
  const form=await req.formData();
  if(form.get('kind')==='standard'){
   const standard=plcStandardValues(form),id=String(form.get('fixtureId')||'');
   if(id){await updatePLCPages(id,[{path:'TEST_fixture_NOT_UPLOADED/standard.png',contentType:'image/png',size:80,pageNumber:3}],null,'standard',standard);const row=await plcRecord(id);return Response.json({standard,record:row?publicPLCRecord(row):null})}
   return Response.json({standard});
  }
  const metrics=await plcRecordedMetrics(form,String(form.get('code')||''));
  const id=String(form.get('fixtureId')||'');
  if(id){
   await updatePLCPages(id,[{path:'TEST_fixture_NOT_UPLOADED/sparse.png',contentType:'image/png',size:80,pageNumber:3}],metrics);
   const row=await plcRecord(id);return Response.json({metrics,record:row?publicPLCRecord(row):null});
  }
  return Response.json({metrics});
 }catch(e){return photoErrorResponse(e)}
}};