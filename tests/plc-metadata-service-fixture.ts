// Disposable Worker entry exercises actual metadata services, NOT image storage or a public route.
import {plcRecordedMetrics,updatePLCPages,plcRecord,publicPLCRecord} from '../lib/plc-photo-records';
import {photoErrorResponse} from '../lib/product-photo-storage';
export default {async fetch(req:Request){
 try{
  const form=await req.formData(),metrics=await plcRecordedMetrics(form,String(form.get('code')||''));
  const id=String(form.get('fixtureId')||'');
  if(id){
   await updatePLCPages(id,[{path:'TEST_fixture_NOT_UPLOADED/sparse.png',contentType:'image/png',size:80,pageNumber:3}],metrics);
   const row=await plcRecord(id);return Response.json({metrics,record:row?publicPLCRecord(row):null});
  }
  return Response.json({metrics});
 }catch(e){return photoErrorResponse(e)}
}};