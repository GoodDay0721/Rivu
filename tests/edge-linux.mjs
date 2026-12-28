// Only run via bash tests/linux.sh --enhanced. Never use desktop settings.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cpSync,readFileSync,writeFileSync,readdirSync,renameSync} from 'node:fs';
import {launch,newProfile,root,until} from './edge-driver.mjs';

const dir=process.cwd();
assert.match(dir,/^\/tmp\/rivu-[a-zA-Z0-9]+$/);
assert.equal(process.env.HOME,dir+'/home');
assert.ok(process.env.DBUS_SESSION_BUS_ADDRESS);
const set=(child,key,value)=>execFileSync('/usr/bin/gsettings',
  ['set','org.gnome.system.proxy'+(child?'.'+child:''),key,JSON.stringify(value)]);
const local='127.0.0.1';
const campus=['localhost','::1','10.0.0.0/8','ZJU.EDU.CN','*.zju.edu.cn'];
set('','ignore-hosts',campus);
for(const name of ['http','https','socks']){
  set(name,'host',local);
  set(name,'port',6268);
}
set('','mode','manual');
const install=(...args)=>execFileSync('/usr/bin/python3',['-I','native/linux/install.py',...args]);
install();
const profile=newProfile();
const regs=profile+'/NativeMessagingHosts';
cpSync('home/.config/microsoft-edge/NativeMessagingHosts',regs,{recursive:true});
// As on Windows, grant in a disposable copy only. The real manifest is optional.
cpSync("extension",".local/enhanced",{recursive:true});
const file=".local/enhanced/manifest.json";
const manifest=JSON.parse(readFileSync(file));
manifest.permissions.push('nativeMessaging');
delete manifest.optional_permissions;
writeFileSync(file,JSON.stringify(manifest));
function hosts(){
  return readdirSync('/proc').filter(pid=>{
    try {
      return readFileSync('/proc/'+pid+'/cmdline','utf8').split('\0')
        .includes(dir+'/home/.local/share/rivu-dev/host.py');
    } catch {return false;}
  });
}

for(const phase of ['fresh','restart']){
  const edge=await launch(".local/enhanced",profile);
  try {
    const {js}=await edge.page(root+'settings.html');
    const request=data=>js('chrome.runtime.sendMessage('+JSON.stringify(data)+')');
    const read=()=>request({type:'read'});
    const proxy=()=>js('chrome.proxy.settings.get({incognito:false})').then(x=>x.value);
    const expect=async kind=>{
      await until(async()=>(await read()).status.kind===kind,'Expected '+kind);
      if(kind!=='active') assert.equal((await proxy()).mode,'system');
      console.log(phase,kind);
    };
    async function save(selected,enabled=true){
      const {settings,revision}=await read();
      Object.assign(settings,{mode:'auto',enabled,selected});
      settings.profiles[1].rules=['nas.example.org'];
      assert.ok(!(await request({type:'save',revision,settings})).error);
    }
    if(phase==='fresh'){
      await save('campus');
      await expect('covered');
      await save('custom');
      await expect('active');
      const {rules}=await proxy();
      assert.deepEqual(rules.bypassList,[...campus,'nas.example.org']);
      assert.equal(rules.fallbackProxy.scheme,'socks5');
      assert.equal(rules.fallbackProxy.port,6268);
      await save('campus');
      await expect('covered');
      await save('custom',false);
      await expect('paused');
      await save('custom');
      await expect('active');
    } else {
      await expect('active');
      set('https','port',7897);
      await expect('unsupported');
      set('socks','host','');
      set('socks','port',0);
      set('http','port',7897);
      await expect('active');
      const {rules}=await proxy();
      assert.equal(rules.proxyForHttp.port,7897);
      assert.deepEqual(rules.proxyForHttp,rules.proxyForHttps);
      assert.ok(!rules.fallbackProxy);
      for(const [mode,kind] of [['none','off'],['auto','unsupported'],['manual','active']]){
        set('','mode',mode);
        await expect(kind);
      }
      assert.equal(hosts().length,1);
      renameSync(regs,regs+'.disabled');
      install('--remove');
      process.kill(Number(hosts()[0]));
      await expect('offline');
      install();
      renameSync(regs+'.disabled',regs);
      await request({type:'retry'});
      await expect('active');
    }
  } finally {await edge.close();}
  await until(()=>!hosts().length,'Host survived browser shutdown');
}
install('--remove');
console.log('GNOME Edge integration passed');
