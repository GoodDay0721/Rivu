import {spawnSync} from 'node:child_process';
import {cpSync,readFileSync,writeFileSync,mkdtempSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {launch,root,until} from './edge-driver.mjs';
import {plan} from '../extension/core/rules.js';
import {defaults} from '../extension/core/settings.js';

function invoke(origin) {
  return spawnSync('.local/Rivu-Windows.exe',[origin],{input:'',windowsHide:true,timeout:7000});
}
const invalid=invoke('chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/');
assert.equal(invalid.status,2);
assert.equal(invalid.stdout.length,0);
const valid=invoke(root);
assert.equal(valid.status,0);
assert.equal(valid.stdout.readUInt32LE(0),valid.stdout.length-4);
const raw=JSON.parse(valid.stdout.subarray(4));
const expected=plan({...defaults(),mode:'auto'},raw);
console.log('Native adapter',raw.kind,raw.adapter??raw.reason??'',raw.bypass?.length??0,'exceptions');
const replay=process.argv.includes('--replay');
if (!process.argv.includes('--edge') && !replay) process.exit(0);

// Test already-registered development hosts only. The optional permission prompt
// cannot be clicked in headless Edge. Use a throwaway, test-only manifest copy.
mkdirSync('.local',{recursive:true});
const interactive=process.argv.includes('--interactive');
assert.ok(!interactive || !replay,'Interactive mode uses only the real host');
const ext=interactive?'extension':mkdtempSync('.local/test-extension-');
if(!interactive) {
  cpSync('extension',ext,{recursive:true});
  const file=ext+'/manifest.json';
  const manifest=JSON.parse(readFileSync(file));
  manifest.permissions.push('nativeMessaging');
  delete manifest.optional_permissions;
  writeFileSync(file,JSON.stringify(manifest));
}

const edge=await launch(ext,undefined,interactive);
try {
  const tab=await edge.page(root+'settings.html');
  const js=tab.js;
  if (replay) {
    // No writes to the system registry. Feed the real, locally read v1 packet to
    // a substitute native port in the throwaway worker. No snapshot file or log.
    const worker=await edge.attach(t=>t.url===root+'worker.js');
    await worker.js(`(() => {
      const packet=${JSON.stringify(raw)};
      chrome.runtime.connectNative=name=>{
        if(name!=='io.github.goodday0721.rivu_dev') throw new Error('Unexpected host');
        let closed=false;
        return {
          onMessage:{addListener:cb=>setTimeout(()=>{if(!closed)cb(packet)},30)},
          onDisconnect:{addListener:()=>{}},
          disconnect(){closed=true;}
        };
      };
    })()`);
  }
  const get=()=>js('chrome.runtime.sendMessage({type:"read"})');
  const info=()=>js('chrome.proxy.settings.get({incognito:false})');
  const click=sel=>js('document.querySelector('+JSON.stringify(sel)+').click()');
  await until(()=>js('document.querySelector("#profiles").options.length>=2'));
  if (interactive) {
    await tab.send('Page.bringToFront');
    assert.equal(await js('chrome.permissions.contains({permissions:["nativeMessaging"]})'),false);
    console.log('Awaiting optional permission in the isolated browser');
  }
  await click('[value="auto"]');
  await click('#preview');
  await until(async()=>{const t=await js('document.querySelector("#previewResult").textContent');return t&&!t.includes('正在读取');},'Permission or preview timed out',interactive?180000:10000);
  if(interactive) {
    assert.equal(await js('chrome.permissions.contains({permissions:["nativeMessaging"]})'),true);
    console.log('Native permission granted in original extension');
  }
  assert.equal((await info()).value.mode,'system');
  if (raw.kind==='active') assert.equal(await js('document.querySelector("#original").hidden'),false);
  await click('#apply');
  await until(async()=>(await get()).settings.enabled,'Could not enable auto');
  await until(async()=>(await get()).status.kind!=='checking','No native response');
  const state=(await get()).status;
  console.log('Automatic mode:',state.kind);
  assert.equal(state.kind,expected.kind==='apply'?'active':expected.kind);
  if (state.kind==='active') {
    const actual=await info();
    assert.equal(actual.value.rules.singleProxy.port,raw.port);
    assert.ok(JSON.stringify(actual.value.rules.bypassList)===JSON.stringify(expected.value.rules.bypassList),'Exception order or contents changed');
    const data=await js('chrome.storage.local.get(null)');
    assert.ok(!Object.hasOwn(data.config,'bypass'));
    assert.equal(data.config.port,null);
  }
  if (process.argv.includes('--campus')) {
    assert.ok(['active','covered'].includes(state.kind));
    const browser=await edge.page('data:text/plain,isolated');
    await browser.send('Network.enable');
    let trace=[];
    browser.on('Network.responseReceived',({type,response})=>{
      if (type==='Document') trace.push({host:new URL(response.url).hostname,status:response.status,ip:response.remoteIPAddress});
    });
    for(const hostname of ['course.zju.edu.cn','classroom.zju.edu.cn','example.com']) {
      trace=[];
      const result=await browser.send('Page.navigate',{url:'https://'+hostname+'/'});
      assert.ok(!result.errorText,result.errorText);
      await until(()=>trace.some(t=>t.host===hostname),'No document response');
      const record=trace.find(t=>t.host===hostname);
      const local=record.ip==='127.0.0.1';
      console.log(hostname,record.status,local?'loopback proxy':'non-loopback');
      assert.equal(record.status,200);
      assert.equal(local,hostname==='example.com');
      if(hostname==='classroom.zju.edu.cn') {
        await until(()=>trace.some(t=>t.host==='zjuam.zju.edu.cn' && t.status===200 && t.ip!=='127.0.0.1'),'SSO page unavailable');
        console.log('SSO reached');
      }
    }
  }
  const popup=await edge.page(root+'popup.html');
  await until(()=>popup.js('document.querySelector("#toggle").getAttribute("aria-checked")==="true"'));
  for(const kind of ['paused',state.kind,'paused']){
    await popup.js('document.querySelector("#toggle").click()');
    await until(async()=>(await get()).status.kind===kind);
    if(kind==='paused') assert.equal((await info()).value.mode,'system');
  }
  if (interactive) {
    assert.equal(await js('chrome.permissions.remove({permissions:["nativeMessaging"]})'),true);
    assert.equal((await info()).value.mode,'system');
    console.log('Paused, optional grant removed and original settings restored');
  }
} finally {await edge.close();}
console.log(replay?'Windows snapshot replay OK (no registration)':'Windows host integration OK');
