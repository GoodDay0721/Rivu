// Smoke-test the extracted store ZIP without injecting the development key.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {id,launch,until} from './edge-driver.mjs';

const {version}=JSON.parse(readFileSync('extension/manifest.json','utf8'));
const file='dist/Rivu-Edge-'+version+'-review.zip';
mkdirSync('.local',{recursive:true});
const stage=mkdtempSync('.local/review-');
execFileSync(process.env.PYTHON || 'python',['-m','zipfile','-e',file,stage]);
const edge=await launch(stage);
try {
  const script='worker-'+version+'.js';
  const worker=await until(async()=>(await edge.list()).find(t=>t.type==='service_worker' && t.url.endsWith('/'+script)));
  const root=worker.url.slice(0,-script.length);
  const tab=await edge.page(root+'settings.html');
  const js=tab.js;
  const read=()=>js('chrome.runtime.sendMessage({type:"read"})');
  await until(()=>js('document.querySelector("#profiles").options.length===2'));
  assert.equal((await read()).status.kind,'paused');
  assert.notEqual(await js('chrome.runtime.id'),id);
  assert.equal(await js('chrome.permissions.contains({permissions:["nativeMessaging"]})'),false);
  assert.equal(await js('document.getElementById("guide").href'),'https://github.com/GoodDay0721/Rivu/blob/main/docs/Store-Companion.md');
  await js('document.querySelector("#port").value="54321";document.querySelector("#port").dispatchEvent(new Event("input"));document.querySelector("#apply").click()');
  await until(async()=>(await read()).status.kind==='active');
  const info=()=>js('chrome.proxy.settings.get({incognito:false})');
  const rules=(await info()).value.rules;
  assert.equal(rules.singleProxy.port,54321);
  assert.deepEqual(rules.bypassList,['zju.edu.cn','*.zju.edu.cn']);
  await js('document.querySelector("#pause").click()');
  await until(async()=>(await read()).status.kind==='paused');
  assert.equal((await info()).value.mode,'system');
  console.log('Review ZIP loaded: separate ID, optional native access, manual control and pause OK');
} finally {await edge.close();}
