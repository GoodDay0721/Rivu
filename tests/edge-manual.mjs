import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import http from 'node:http';
import {once} from 'node:events';
import {launch,newProfile,root,until} from './edge-driver.mjs';

const profile=newProfile();
const inputs=(id,value)=>`document.getElementById('${id}').value=${JSON.stringify(value)};document.getElementById('${id}').dispatchEvent(new Event('input'))`;
const read='chrome.runtime.sendMessage({type:"read"})';
const info='chrome.proxy.settings.get({incognito:false})';
const click=id=>"document.getElementById('"+id+"').click()";
const proxy=http.createServer((req,res)=>{
  if (req.url!=='http://rivu-e2e.test/route') return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':'text/plain'}).end('local proxy reached');
});
proxy.on('connect',(_,socket)=>socket.destroy());
proxy.listen(0,'127.0.0.1');
await once(proxy,'listening');
const port=proxy.address().port;
async function shot(tab,file,width,height) {
  await tab.send('Emulation.setDeviceMetricsOverride',{width,height,mobile:false,deviceScaleFactor:1});
  const {data}=await tab.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
  writeFileSync('.local/'+file+'.png',Buffer.from(data,'base64'));
}
try {
  for(const phase of ['fresh','resume','paused']){
    const edge=await launch('extension',profile);
    try {
      const tab=await edge.page(root+'settings.html');
      const js=tab.js;
      await until(()=>js('document.querySelector("#profiles").options.length>=2'),'Settings did not load');
      const get=()=>js(read);
      const expect=kind=>until(async()=>(await get()).status.kind===kind,'Expected '+kind);
      const granted=await js('chrome.permissions.contains({permissions:["nativeMessaging"]})');
      assert.equal(granted,false);
      console.log(phase,(await get()).status.kind,(await js(info)).value.mode);
      if (phase==='fresh') {
        assert.equal((await js(info)).value.mode,'system');
        assert.equal((await get()).settings.enabled,false);
        const welcome=await edge.page(root+'popup.html');
        await until(()=>welcome.js('!document.getElementById("welcome").hidden'));
        assert.equal(await welcome.js('document.getElementById("controls").hidden'),true);
        assert.equal(await js('document.getElementById("version").textContent'),await js('chrome.runtime.getManifest().version'));
        await js(inputs('port','65536'));
        await js(click('apply'));
        await until(()=>js('document.getElementById("feedback").classList.contains("error")'));
        assert.equal((await js(info)).value.mode,'system');
        await js(inputs('port',String(port)));
        await js(inputs('host','course.zju.edu.cn'));
        await js(click('check'));
        assert.match(await js('document.querySelector("#result").textContent'),/预计直连/);
        await js(click('apply'));
        await expect('active');
        assert.deepEqual((await js(info)).value.rules.bypassList,['zju.edu.cn','*.zju.edu.cn']);
        await shot(tab,'manual',1140,900);
        const proxied=await edge.page('http://rivu-e2e.test/route');
        assert.equal(await proxied.js('document.body.innerText'),'local proxy reached');
        await js(click('add'));
        await js(inputs('name','家庭网络'));
        await js(inputs('rules','nas.example.org\n192.168.9.0/24'));
        await js(click('apply'));
        await until(async()=>(await js(info)).value.rules?.bypassList[0]==='nas.example.org');
        assert.deepEqual((await js(info)).value.rules.bypassList,['nas.example.org','192.168.9.0/24']);
        const pop=await edge.page(root+'popup.html');
        await until(()=>pop.js('document.querySelector("#current").textContent==="家庭网络"'));
        await pop.js('document.querySelector("#profiles").value="campus";document.querySelector("#profiles").dispatchEvent(new Event("change"))');
        await pop.js(click('use'));
        await until(async()=>(await js(info)).value.rules?.bypassList[0]==='zju.edu.cn');
        await shot(pop,'popup',344,420);
        await js(click('pause'));
        await until(()=>js('document.querySelector("#feedback").textContent.includes("其他窗口")'),'Stale settings should be rejected');
      } else if (phase==='resume') {
        await expect('active');
        assert.equal((await js(info)).value.rules.singleProxy.port,port);
        await js(click('pause'));
        await expect('paused');
        assert.equal((await js(info)).value.mode,'system');
      } else {
        await expect('paused');
        assert.equal((await js(info)).value.mode,'system');
        assert.equal((await get()).settings.profiles.length,3);
      }
    } finally {await edge.close();}
  }
} finally {proxy.closeAllConnections();proxy.close();}
console.log('Manual Edge tests passed');
