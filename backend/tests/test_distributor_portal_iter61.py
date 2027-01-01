"""Extra legacy fallback and web/mobile stale-state privacy on disposable Worker/D1."""
import os
from pathlib import Path
import subprocess

ROOT = Path('/app')


def test_legacy_fallback_and_state_redaction():
    source = (ROOT/'tests/distributor-portal-review-iter60.mts').read_text()
    marker = ' await put(fixture());await clearOwn();\n if(process.env.PORTAL_BROWSER'
    assert source.count(marker) == 1
    extra = r'''
 await check('19 own historical fallback is private read-only and first save preserves legacy fields',async()=>{
  const legacy=fixture(),legacyA={favourites:['TEST_SKU'],prices:{[priceId()]:{code:'TEST_SKU',color:'Blue',amount:123.45,basis:'exclusive',targetMargin:25}},cart:[row()],requestId:randomUUID()};
  const legacyB={favourites:['TEST_SECOND'],prices:{[priceId()]:{code:'TEST_SKU',color:'Blue',amount:234.56,basis:'inclusive',targetMargin:30}},cart:[row({qty:7})],requestId:randomUUID()};
  legacy.distributorPortal={TEST_A:legacyA,TEST_B:legacyB};await put(legacy);const before=await snap();
  assert.deepEqual((await view()).data.preferences,{...legacyA,version:0});assert.deepEqual((await view(b)).data.preferences,{...legacyB,version:0});assert.deepEqual(await snap(),before);
  const saved=await pref({action:'favourite',code:'TEST_SKU',active:false});assert.equal(saved.status,200);
  const expected={...legacyA,favourites:[],version:1};assert.deepEqual(saved.data.preferences,expected);assert.deepEqual((await view()).data.preferences,expected);
  assert.deepEqual((await view(b)).data.preferences,{...legacyB,version:0});assert.deepEqual(await snap(),before);
  assert.equal((await pref({action:'sellingPrice',code:'TEST_SKU',color:'Blue',remove:true})).status,200);
  assert.deepEqual((await view()).data.preferences.prices,{});assert.deepEqual((await view()).data.preferences.favourites,[]);assert.deepEqual(await snap(),before);
 });
 await check('20 legacy JSON redacted from web mobile stale409 and successful state writes',async()=>{
  const legacy=fixture();legacy.distributorPortal={TEST_A:{prices:{[priceId()]:{code:'TEST_SKU',color:'Blue',amount:123.45,basis:'exclusive',targetMargin:25}},favourites:['TEST_SKU'],cart:[row()],requestId:randomUUID()}};await put(legacy);
  const safe=(data:any)=>{assert.ok(Array.isArray(data.state?.products));for(const secret of ['distributorPortal','123.45','targetMargin','favourites'])assert.ok(!JSON.stringify(data).includes(secret),'Legacy private value in response '+secret)};
  const action={type:'attendanceSave',revision:-1,date:'2026-12-01',recorder:'TEST',lines:[]},before=await snap();
  for(const cookie of [admin,production]){const r=await api('/api/state',action,cookie);assert.equal(r.status,409);safe(r.data)}
  for(const s of mobile.filter(s=>s.realm==='admin'||s.username==='test_production')){
   const r=await mf.dispatchFetch(base+'/api/mobile/state',{method:'POST',headers:{Authorization:'Bearer '+s.token,'X-SP-Mobile-Realm':s.realm,'Content-Type':'application/json'},body:JSON.stringify(action)});assert.equal(r.status,409);safe(await r.json());
  }
  assert.deepEqual(await snap(),before);
  const success=await api('/api/state',{type:'color',name:'TEST_EXTRA_COLOUR',revision:before.revision},admin);assert.equal(success.status,200,JSON.stringify(success.data));safe(success.data);
  const after=JSON.parse((await snap()).payload);assert.deepEqual(after.distributorPortal,legacy.distributorPortal);
 });
'''
    source = source.replace(marker, extra + marker).replace('iter60', 'iter61_extra')
    script = ROOT/'tests/TEST_distributor_portal_iter61_extra.mts'
    env = os.environ.copy()
    env.pop('PORTAL_BROWSER', None)
    try:
        with script.open('x') as stream:
            stream.write(source)
        run = subprocess.run([str(ROOT/'node_modules/.bin/tsx'), str(script)], cwd=ROOT, env=env, capture_output=True, text=True, timeout=240)
        (ROOT/'test_reports/portal_extra_iter61.log').write_text(run.stdout + run.stderr)
        print(run.stdout)
        assert run.returncode == 0, run.stdout + run.stderr
    finally:
        script.unlink(missing_ok=True)