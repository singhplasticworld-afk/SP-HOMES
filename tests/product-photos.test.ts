// Photo source resolution and pure product persistence regression.
import assert from 'node:assert/strict';
import {productPhoto} from '../lib/product-photo-source';
import {productPhotos} from '../lib/product-photos';
import fs from 'node:fs';
import {photoImageFormat} from '../lib/photo-image';
import {uploadErrorMessage} from '../src/utils/upload';
const before=structuredClone(productPhotos),id='90000000-0000-4000-8000-000000000001';
assert.deepEqual(productPhoto({code:'ST01'}),productPhotos.ST01);
assert.deepEqual(productPhoto({code:'ST01',photoId:null}),{});
assert.deepEqual(productPhoto({code:'ST01',photoId:id}),{photo:'/api/product-photos/'+id,photoNote:'Product photo'});
assert.deepEqual(productPhotos,before);
console.log('PASS static fallback unchanged, uploaded override, explicit-null no fallback');
for(const [ext,type] of [['jpg','image/jpeg'],['png','image/png'],['webp','image/webp']]){
 const bytes=new Uint8Array(fs.readFileSync('tests/fixtures/product-photos/TEST_real.'+ext));
 assert.deepEqual(photoImageFormat(bytes),{type,ext:ext==='jpg'?'jpg':ext,width:3,height:2});
 assert.equal(photoImageFormat(bytes.slice(0,bytes.length-8)),null);
 console.log('PASS genuine '+type+' dimensions and truncated rejection');
}
const corrupt=new Uint8Array(24);corrupt.set([255,216,255,224]);corrupt.set([255,217],22);
assert.equal(photoImageFormat(corrupt),null);
const png=new Uint8Array(fs.readFileSync('tests/fixtures/product-photos/TEST_real.png'));
const dimensions=new DataView(png.buffer);dimensions.setUint32(16,0);assert.equal(photoImageFormat(png),null);
dimensions.setUint32(16,10000);dimensions.setUint32(20,10000);assert.equal(photoImageFormat(png),null);
assert.match(uploadErrorMessage(413),/too large.*smaller/i);
const field=fs.readFileSync('app/product-photo-field.tsx','utf8');
assert.match(field,/response\.json\(\)\.catch\(\(\)=>null\)/);
assert.match(field,/data\?\.error\|\|uploadErrorMessage\(response.status\)/);
const admin=fs.readFileSync('app/operations-client.tsx','utf8');
assert.match(admin,/productPhoto\(\{code:p.code,photoId:p.photoId\}\)/);
console.log('PASS corrupt JPEG shape, invalid pixel bounds, non-JSON413 copy wiring, admin source integration (static check)');