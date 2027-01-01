// Exercise the old listing and new candidate in the same disposable profile.
// The catalog public key is used only in the disposable copy, never in an upload.
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import assert from 'node:assert/strict';
import {newProfile,launch,until,id as devID} from './edge-driver.mjs';
import {testCampus} from './campus.mjs';
import {plan} from '../extension/core/rules.js';

const catalog='cdjchojehfchbhiehgopgcobnkpgapfp';
const live=process.argv.includes('--interactive');
const campus=process.argv.includes('--campus');
const {version}=JSON.parse(readFileSync('extension/manifest.json'));
const base=process.env.RIVU_BASELINE || 'dist/Rivu-Standalone-0.4.0.zip';
const zip='dist/Rivu-Edge-'+version+'-review.zip';
const profile=newProfile();
const dir=mkdtempSync('.local/upgrade-');
const hash=data=>createHash('sha256').update(data).digest('hex');
const useCatalog=live || process.argv.includes('--catalog');
const key=useCatalog?readFileSync('.local/catalog-public.txt','utf8').trim():null;
if(useCatalog) assert.equal(hash(Buffer.from(key,'base64')).slice(0,32).replace(/./g,c=>String.fromCharCode(97+parseInt(c,16))),catalog);
if(campus) assert.ok(live);
if(useCatalog) assert.equal(hash(readFileSync(base)),'ceddadbea54ad65681ff463c459cbef9d39e742366dd9063b42c44553cc0f3fb');
const exe='.local/Rivu-Store-Windows.exe';
const call=id=>spawnSync(exe,['chrome-extension://'+id+'/'],{input:'',timeout:7000,windowsHide:true});
for(const origin of [devID,'a'.repeat(32)]){
  const reply=call(origin);
  assert.equal(reply.status,2);
  assert.equal(reply.stdout.length,0);
}
const frame=call(catalog);
assert.equal(frame.status,0);
assert.equal(frame.stdout.readUInt32LE(0),frame.stdout.length-4);
const raw=JSON.parse(frame.stdout.subarray(4));
console.log('Catalog host accepted listing ID, rejected two other origins. Adapter:',raw.kind);
if(live) assert.ok(raw.kind==='active','Start the supported proxy before interactive testing');
const manualPort=live?raw.port:54123;
let previous,identity,edge,reload;
try {
  for (const phase of ['before','upgrade',...(live?['restart']:[])]){
    if(phase!=='restart'){
      execFileSync(process.env.PYTHON || 'python',['-m','zipfile','-e',phase==='before'?base:zip,dir]);
      const file=dir+'/manifest.json';
      const manifest=JSON.parse(readFileSync(file));
      assert.ok(!manifest.key);
      assert.equal(manifest.default_locale,'zh_CN');
      assert.deepEqual(manifest.permissions,['proxy','storage']);
      assert.deepEqual(manifest.optional_permissions,phase==='before'?undefined:['nativeMessaging']);
      assert.equal(manifest.version,phase==='before'?'0.4.0':version);
      if(useCatalog) writeFileSync(file,JSON.stringify({...manifest,key}));
    }
    if(phase==='upgrade') await reload();
    else edge=await launch(dir,profile,live && phase==='before');
    const script=phase==='before'?'worker.js':'worker-'+version+'.js';
    const worker=await until(async()=>(await edge.list()).find(t=>t.type==='service_worker' && t.url.endsWith('/'+script)));
    const root=worker.url.slice(0,-script.length);
    if(useCatalog) assert.equal(root,'chrome-extension://'+catalog+'/');
    identity??=root;
    assert.equal(root,identity);
    const tab=await edge.page(root+'settings.html');
    const js=tab.js;
    const read=()=>js('chrome.runtime.sendMessage({type:"read"})');
    const info=()=>js('chrome.proxy.settings.get({incognito:false})').then(x=>x.value);
    const allowed=()=>js('chrome.permissions.getAll().then(x=>x.permissions.includes("nativeMessaging"))');
    const click=sel=>js('document.querySelector('+JSON.stringify(sel)+').click()');
    const ready=phase==='before'?2:3;
    await until(()=>js('document.querySelector("#profiles").options.length==='+ready),'Settings were not restored',18000);
    assert.equal(await js('chrome.runtime.getManifest().name'),'Rivu');
    if(phase==='before'){
      assert.equal((await read()).status.kind,'paused');
      const initial=await read();
      const cfg=initial.settings;
      cfg.profiles.push({id:'upgrade-test',name:'升级验证',rules:['nas.rivu.test','192.168.10.0/24']});
      Object.assign(cfg,{enabled:true,port:manualPort});
      previous=await js('chrome.runtime.sendMessage('+JSON.stringify({type:'save',settings:cfg,revision:initial.revision})+')');
      assert.equal(previous.status.kind,'active');
      console.log('0.4.0 manual configuration saved');
      reload=()=>js('setTimeout(()=>chrome.runtime.reload(),100);true');
      continue;
    }
    assert.equal(await js('chrome.runtime.getManifest().version'),version);
    const state=await read();
    if(phase==='upgrade'){
      assert.deepEqual(state.settings,previous.settings);
      assert.equal(state.revision,previous.revision);
      assert.equal(state.status.kind,'active');
      assert.equal((await info()).rules.singleProxy.port,manualPort);
      assert.equal(await allowed(),false);
      assert.equal((await js('chrome.runtime.sendMessage({type:"preview"})')).kind,'permission');
      const auto={...state.settings,mode:'auto'};
      const refused=await js('chrome.runtime.sendMessage('+JSON.stringify({type:'save',settings:auto,revision:state.revision})+')');
      assert.ok(refused.error);
      assert.equal((await read()).revision,previous.revision);
      assert.equal((await info()).rules.singleProxy.port,manualPort);
      console.log('Manual profiles preserved, no automatic grant, ungranted transition refused');
      if(!live){await click('#pause');await until(async()=>(await info()).mode==='system');continue;}
      await tab.send('Page.bringToFront');
      await click('[value="auto"]');
      await click('#preview');
      console.log('Waiting for the real Edge permission prompt');
      await until(()=>js('document.getElementById("previewResult").textContent && !document.getElementById("previewResult").textContent.includes("正在读取")'),'No permission or host response',240000);
      assert.ok(await js('document.getElementById("previewResult").textContent.includes("本机端口")'),'Preview failed');
      assert.equal(await allowed(),true);
      assert.equal((await read()).revision,previous.revision);
      assert.deepEqual((await info()).rules.bypassList,previous.settings.profiles[0].rules);
      await click('#apply');
      await until(async()=>(await read()).settings.mode==='auto');
    }
    const expected=plan({...previous.settings,mode:'auto'},raw);
    const kind=expected.kind==='apply'?'active':expected.kind;
    await until(async()=>{const current=await read();return current.settings.mode==='auto' && current.status.kind===kind;},'Expected auto mode after grant');
    assert.equal(await allowed(),true);
    const actual=await info();
    if(kind==='active'){
      assert.equal(actual.rules.singleProxy.port,raw.port);
      assert.ok(JSON.stringify(actual.rules.bypassList)===JSON.stringify(expected.value.rules.bypassList),'Exception list mismatch');
    }else{assert.equal(kind,'covered');assert.equal(actual.mode,'system');}
    assert.deepEqual((await read()).settings.profiles,previous.settings.profiles);
    assert.equal((await read()).settings.port,manualPort);
    console.log(phase,'automatic rules confirmed, original exceptions preserved:',raw.bypass.length);
    if(phase==='upgrade' && campus) await testCampus(edge);
    if(phase==='restart'){
      await click('#pause');
      await until(async()=>(await info()).mode==='system');
      await click('#apply');
      await until(async()=>(await read()).status.kind===kind);
      await click('#revoke');
      await until(async()=>!await allowed() && (await read()).status.kind==='paused');
      assert.equal((await info()).mode,'system');
      await click('[value="manual"]');
      await click('#apply');
      await until(async()=>(await read()).settings.mode==='manual' && (await info()).rules?.singleProxy?.port===manualPort);
      await click('#pause');
      await until(async()=>(await info()).mode==='system');
      console.log('Pause, resume, revoke, recover old manual port, restore system: OK');
    }
    if(phase==='upgrade'){await edge.close();edge=null;}
  }
}finally{await edge?.close();}
console.log('Upgrade test complete');
