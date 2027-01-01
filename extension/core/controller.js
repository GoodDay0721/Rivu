import {defaults,validate} from './settings.js';
import {equivalent,plan} from './rules.js';

// #if companion
import {parseSnapshot} from './rules.js';
export const HOST='io.github.goodday0721.rivu_dev';
const grant={permissions:['nativeMessaging']};
// #endif
const scope='regular_only';
const OWN='controlled_by_this_extension', FREE='controllable_by_this_extension';
const eligible = info => info.levelOfControl===OWN ||
  (info.levelOfControl===FREE && info.value?.mode==='system');

// One serializer for user actions, startup, OS updates and browser callbacks.
// This prevents a late reply from a disconnected native host reviving a paused profile.
export function createController(api, notify, timeout=6000, backoffs=[1200,3500,9000]) {
  const proxy=api.proxy.settings;
  const get=()=>proxy.get({incognito:false});
  const clear=()=>proxy.clear({scope});
  let cfg=defaults(), revision='initial', status={kind:'paused'}, raw=null;
  let tail=Promise.resolve(), broken=false;
  // #if companion
  let pipe=null, timer, retryTimer, generation=0;
  // #endif
  const read=()=>({settings:cfg,revision,status});
  function publish(next) { status=next; notify(read()); }
  // #if companion
  function disconnect() {
    clearTimeout(timer);
    clearTimeout(retryTimer);
    generation++;
    const old=pipe;
    pipe=null;
    raw=null;
    old?.disconnect();
  }
  // #endif
  async function release(info) {
    info ??= await get();
    // clear removes this extension's own value only, even under another controller.
    if (info.levelOfControl!==FREE) {
      await clear();
      if ((await get()).levelOfControl===OWN) throw new Error('代理设置仍被占用');
    }
  }
  function enqueue(fn) {
    const task=tail.then(fn);
    tail=task.catch(async ()=>{
      // #if companion
      disconnect();
      // #endif
      try { await release(); publish({kind:'error'}); }
      catch { publish({kind:'stuck'}); }
    });
    return task;
  }
  async function reconcile() {
    const info=await get();
    if (!cfg.enabled) {
      await release(info);
      publish({kind:broken?'invalid':'paused'});
      return;
    }
    if (!eligible(info)) {
      await release(info);
      publish({kind:'conflict'});
      return;
    }
    // #if companion
    if (cfg.mode==='auto' && !raw) {
      await release(info);
      publish({kind:pipe?'checking':'offline'});
      return;
    }
    // #endif
    const {value,...next}=plan(cfg,raw);
    if (!value) {
      await release(info);
      publish(next);
      return;
    }
    if (info.levelOfControl!==OWN || !equivalent(info.value,value)) {
      await proxy.set({scope,value});
      const after=await get();
      if (after.levelOfControl!==OWN || !equivalent(after.value,value)) {
        await release(after);
        publish({kind:'error'});
        return;
      }
    }
    publish({...next,kind:'active'});
  }
  async function start(attempt=0) {
    // #if companion
    disconnect();
    // #endif
    if (!cfg.enabled || cfg.mode==='manual') return reconcile();
    // #if companion
    const info=await get();
    await release(info);
    if (!eligible(info) || !eligible(await get())) return publish({kind:'conflict'});
    if (!await api.permissions.contains(grant)) return publish({kind:'permission'});
    publish({kind:'checking'});
    watchHost(api.runtime.connectNative(HOST),attempt);
    // #endif
  }
  // #if companion
  function watchHost(active,attempt=0) {
    pipe=active;
    const gone=()=>enqueue(async()=>{
      if (pipe!==active) return;
      disconnect();
      await reconcile();
      // Bound reconnects even when a failing host emits one packet and exits.
      const stamp=generation;
      if (attempt<backoffs.length && status.kind==='offline') {
        retryTimer=setTimeout(()=>enqueue(async()=>{
          if (stamp===generation && !pipe && cfg.enabled && cfg.mode==='auto') await start(attempt+1);
        }),backoffs[attempt]);
      }
    });
    if (!raw) timer=setTimeout(gone,timeout);
    active.onDisconnect.addListener(()=>{
      void api.runtime.lastError;
      if (pipe===active) gone();
    });
    active.onMessage.addListener(data=>enqueue(async()=>{
      if (pipe!==active) return;
      clearTimeout(timer);
      raw=data??{};
      await reconcile();
    }));
  }
  // #endif
  async function init() {
    const saved=await api.storage.local.get(['config','revision']);
    if (saved.config!==undefined) {
      try { cfg=validate(saved.config); }
      catch { broken=true; }
      revision=saved.revision??'legacy';
    }
    await start();
  }
  async function dispatch(msg,candidate) {
    if (msg.type==='read') return read();
    if (msg.type==='retry') {await start(); return read();}
    if (msg.type!=='save') return {error:'命令无效'};
    if (msg.revision!==revision) return {error:'配置已在其他窗口更改，请刷新后再试'};
    let next;
    try { next=validate(msg.settings); }
    catch(err) { return {error:err.message}; }
    // #if companion
    if (next.enabled && next.mode==='auto' && !await api.permissions.contains(grant)) {
      return {error:'增强模式尚未获准访问本机组件，请在设置中授权'};
    }
    if (next.enabled && next.mode==='auto' && cfg.enabled && cfg.mode==='manual') {
      if (!candidate?.connected) return {error:'本机组件未连接，已保留当前手动配置。请检查组件安装后重试。'};
      const result=plan(next,candidate.data);
      if (!['apply','covered'].includes(result.kind)) {
        return {error:'本机代理已关闭或设置不受支持，已保留当前手动配置。'};
      }
    }
    // #endif
    const key=crypto.randomUUID();
    // #if companion
    const reuse=pipe && cfg.enabled && next.enabled && next.mode==='auto';
    if (candidate) {
      // From here on, updates are queued behind this save, including disconnects.
      candidate.detach();
      disconnect();
      raw=candidate.data;
      watchHost(candidate.port);
    }
    // #endif
    try { await api.storage.local.set({config:next,revision:key}); }
    catch {
      // #if companion
      if (candidate) disconnect();
      // #endif
      return {error:'无法保存配置，已保留原设置。'};
    }
    cfg=next;
    broken=false;
    revision=key;
    // #if companion
    if (reuse || candidate) {
      await reconcile();
      return read();
    }
    // #endif
    await start();
    return read();
  }
  // #if companion
  // Wait outside the serializer. A slow host must never block a manual pause.
  // Keep the port alive until the handover so no extra process or proxy reset is needed.
  async function probe(msg) {
    if (!await api.permissions.contains(grant)) return msg?
      {error:'尚未授权本机通信，已保留当前配置。'}:{kind:'permission'};
    if (!msg && pipe && raw) return parseSnapshot(raw);
    let port;
    try { port=api.runtime.connectNative(HOST); }
    catch { return msg?{error:'无法连接本机组件，已保留当前配置。'}:{kind:'offline'}; }
    let ready;
    const first=new Promise(resolve=>{ready=resolve;});
    const candidate={port,connected:true,data:null,detach(){
      port.onMessage.removeListener(packet);
      port.onDisconnect.removeListener(gone);
    }};
    function packet(data) {candidate.data=data;ready();}
    function gone() {void api.runtime.lastError;candidate.connected=false;ready();}
    port.onMessage.addListener(packet);
    port.onDisconnect.addListener(gone);
    const deadline=setTimeout(gone,timeout);
    try {
      await first;
      clearTimeout(deadline);
      if (!msg) return candidate.connected?parseSnapshot(candidate.data):{kind:'offline'};
      return await enqueue(()=>dispatch(msg,candidate));
    } finally {
      if (pipe!==port) {candidate.detach();port.disconnect();}
    }
  }
  // #endif
  function request(msg) {
    // #if companion
    if (msg.type==='preview') return probe();
    if (msg.type==='save' && msg.revision===revision && cfg.enabled && cfg.mode==='manual'
        && msg.settings?.enabled===true && msg.settings.mode==='auto') return probe(msg);
    // #endif
    return enqueue(()=>dispatch(msg));
  }
  return {
    init:()=>enqueue(init),
    request,
    policyChanged:info=>enqueue(async()=>{
      if (!cfg.enabled || info.levelOfControl===OWN) return;
      if (status.kind==='active') await reconcile();
      else if (status.kind==='conflict' && eligible(await get())) await start();
    }),
    // #if companion
    permissionLost:()=>enqueue(async()=>{
      if (cfg.enabled && cfg.mode==='auto') await start();
    })
    // #endif
  };
}
