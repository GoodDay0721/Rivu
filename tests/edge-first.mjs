// The first-listing ZIP is exercised as shipped, without the development ID or native host.
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import http from 'node:http';
import {launch,newProfile,until,id,root as developmentOrigin} from './edge-driver.mjs';
import {testCampus} from './campus.mjs';

const {version}=JSON.parse(readFileSync('extension/manifest.json','utf8'));
const archive='dist/Rivu-Standalone-'+version+'.zip';
const art=process.argv.includes('--screenshots');
const profile=newProfile();
const extracted=mkdtempSync('.local/first-');
execFileSync(process.env.PYTHON||'python',['-m','zipfile','-e',archive,extracted]);
const shots='docs/store/first/screenshots';
async function capture(page,name) {
  if (!art) return;
  mkdirSync(shots,{recursive:true});
  await page.js('document.activeElement.blur();document.fonts.ready.then(()=>true)');
  await page.js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
  const {data}=await page.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  writeFileSync(shots+'/'+name+'.png',Buffer.from(data,'base64'));
}

function fixture(proxy) {
  const server=http.createServer((req,res)=>{
    const ok=proxy ? /^http:\/\/[a-z]+\.rivu\.test:\d+\/check$/.test(req.url) : req.url==='/check';
    if (!ok) return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});
    res.end(proxy?'via test proxy':'direct fixture');
  });
  server.on('connect',(_,socket)=>socket.destroy());
  server.listen(0,'127.0.0.1');
  return server;
}
const origin=fixture(false), proxy=fixture(true);
try {
  await Promise.all([once(origin,'listening'),once(proxy,'listening')]);
  const originPort=origin.address().port, port=proxy.address().port;
  for (const stage of ['fresh','restart','paused']) {
    const edge=await launch(extracted,profile,false,true);
    try {
      const worker=await until(async()=>(await edge.list()).find(t=>t.type==='service_worker' && t.url.endsWith('/worker.js')));
      const root=worker.url.slice(0,-'worker.js'.length);
      assert.notEqual(root,'chrome-extension://'+id+'/');
      const page=await edge.page(root+'settings.html');
      const js=page.js;
      await page.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
      const read=()=>js('chrome.runtime.sendMessage({type:"read"})');
      const actual=()=>js('chrome.proxy.settings.get({incognito:false})').then(x=>x.value);
      const set=(name,value)=>js('setField('+JSON.stringify(name)+','+JSON.stringify(value)+')');
      const click=name=>js('f('+JSON.stringify(name)+').click()');
      const status=kind=>until(async()=>(await read()).status.kind===kind,'Expected '+kind);
      const route=async name=>{
        const tab=await edge.page('http://'+name+'.rivu.test:'+originPort+'/check');
        return tab.js('document.body.innerText');
      };
      await until(()=>js('document.querySelector("#profiles").options.length>=2'));
      await js("const f=id=>document.getElementById(id);const setField=(id,v)=>{f(id).value=v;f(id).dispatchEvent(new Event('input'));}");
      const uses=await js('chrome.permissions.getAll()');
      assert.deepEqual(uses.permissions.sort(),['proxy','storage']);
      assert.deepEqual(uses.origins,[]);
      assert.equal(await js('chrome.runtime.getManifest().name'),'Rivu');
      assert.match(await js('chrome.runtime.getManifest().description'),/本机 HTTP 代理/);
      assert.equal(await js('!!(f("auto")||f("preview")||f("guide"))'),false);
      if(stage==='fresh'){
        await status('paused');
        assert.equal((await actual()).mode,'system');
        const message=await js('chrome.runtime.sendMessage({type:"preview"})');
        assert.ok(message.error);
        const auto=await js('chrome.runtime.sendMessage({type:"read"}).then(x=>chrome.runtime.sendMessage({type:"save",revision:x.revision,settings:{...x.settings,mode:"auto",enabled:true}}))');
        assert.ok(auto.error);
        await set('port','65536');
        await click('apply');
        await until(()=>js('f("feedback").classList.contains("error")'));
        assert.equal((await actual()).mode,'system');
        await set('port','8080');
        await set('host','course.zju.edu.cn');
        await click('check');
        assert.match(await js('f("result").textContent'),/预计直连/);
        await capture(page,'01-setup');
        await click('add');
        await set('name','家庭网络');
        await set('rules','nas.home\n192.168.1.0/24');
        await click('pause');
        await until(()=>js('f("heading").textContent==="分流设置"'));
        await set('host','192.168.1.26');
        await click('check');
        assert.match(await js('f("result").textContent'),/192\.168\.1\.0\/24/);
        await capture(page,'02-profiles');
        await set('port',String(port));
        await set('rules','nas.rivu.test\n192.168.1.0/24');
        await set('host','notnas.rivu.test');
        await click('check');
        assert.match(await js('f("result").textContent'),/未命中/);
        assert.equal((await actual()).mode,'system');
        await click('apply');
        await status('active');
        assert.equal(await route('nas'),'direct fixture');
        assert.equal(await route('notnas'),'via test proxy');
        assert.deepEqual((await actual()).rules.bypassList,['nas.rivu.test','192.168.1.0/24']);
        console.log('Direct and proxied destinations verified with separate localhost servers');
      } else if(stage==='restart'){
        await status('active');
        assert.equal((await actual()).rules.singleProxy.port,port);
        assert.equal(await route('nas'),'direct fixture');
        const popup=await edge.page(root+'popup.html');
        await until(()=>popup.js('document.getElementById("current").textContent==="家庭网络"'));
        await popup.js('const p=document.getElementById("profiles");p.value="campus";p.dispatchEvent(new Event("change"));document.getElementById("use").click()');
        await until(async()=>(await actual()).rules?.bypassList?.[0]==='zju.edu.cn');
        assert.equal(await route('nas'),'via test proxy');
        await popup.js('document.getElementById("toggle").click()');
        await status('paused');
        assert.equal((await actual()).mode,'system');
      } else {
        await status('paused');
        assert.equal((await actual()).mode,'system');
        assert.equal((await read()).settings.profiles.length,3);
        if(process.argv.includes('--campus')){
          // The test harness supplies the trusted port through the manual UI.
          // The extension in the ZIP never calls the Windows program.
          const frame=execFileSync('.local/Rivu-Windows.exe',[developmentOrigin],{
            input:'',timeout:7000,windowsHide:true
          });
          assert.equal(frame.readUInt32LE(0),frame.length-4);
          const snapshot=JSON.parse(frame.subarray(4));
          assert.ok(snapshot.kind==='active' && snapshot.adapter==='boostnet','Local HTTP proxy required');
          assert.equal((await read()).settings.selected,'campus');
          await set('port',String(snapshot.port));
          await click('apply');
          await status('active');
          try {await testCampus(edge);}
          finally {
            await click('pause');
            await status('paused');
            assert.equal((await actual()).mode,'system');
          }
        }
      }
      console.log('Standalone:',stage,'OK');
    } finally {await edge.close();}
  }
} finally {
  for(const server of [origin,proxy]) {server.closeAllConnections();server.close();}
}
