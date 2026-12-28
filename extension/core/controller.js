import {defaults,validate} from './settings.js';
import {equivalent,parseSnapshot,plan} from './rules.js';

export const HOST='io.github.goodday0721.rivu_dev';
const scope='regular_only';
const OWN='controlled_by_this_extension', FREE='controllable_by_this_extension';
const eligible = info => info.levelOfControl===OWN ||
  (info.levelOfControl===FREE && info.value?.mode==='system');
const grant={permissions:['nativeMessaging']};

// One serializer for user actions, startup, OS updates and browser callbacks.
// This prevents a late reply from a disconnected native host reviving a paused profile.
export function createController(api, notify, timeout=6000, backoffs=[1200,3500,9000]) {
  const proxy=api.proxy.settings;
  const get=()=>proxy.get({incognito:false});
  const clear=()=>proxy.clear({scope});
  let cfg=defaults(), revision='initial', status={kind:'paused'}, raw=null;
  let pipe=null, timer, retryTimer, generation=0, tail=Promise.resolve(), broken=false;
  const read=()=>({settings:cfg,revision,status});
  function publish(next) { status=next; notify(read()); }
  function disconnect() {
    clearTimeout(timer);
    clearTimeout(retryTimer);
    generation++;
    const old=pipe;
    pipe=null;
    raw=null;
    old?.disconnect();
  }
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
      disconnect();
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
    if (cfg.mode==='auto' && !raw) {
      await release(info);
      publish({kind:pipe?'checking':'offline'});
      return;
    }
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
    disconnect();
    if (!cfg.enabled || cfg.mode==='manual') return reconcile();
    const info=await get();
    await release(info);
    if (!eligible(info) || !eligible(await get())) return publish({kind:'conflict'});
    if (!await api.permissions.contains(grant)) return publish({kind:'permission'});
    publish({kind:'checking'});
    const active=api.runtime.connectNative(HOST);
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
    timer=setTimeout(gone,timeout);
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
  async function init() {
    const saved=await api.storage.local.get(['config','revision']);
    if (saved.config!==undefined) {
      try { cfg=validate(saved.config); }
      catch { broken=true; }
      revision=saved.revision??'legacy';
    }
    await start();
  }
  async function dispatch(msg) {
    if (msg.type==='read') return read();
    if (msg.type==='retry') {await start(); return read();}
    if (msg.type!=='save') return {error:'命令无效'};
    if (msg.revision!==revision) return {error:'配置已在其他窗口更改，请刷新后再试'};
    let next;
    try { next=validate(msg.settings); }
    catch(err) { return {error:err.message}; }
    if (next.enabled && next.mode==='auto' && !await api.permissions.contains(grant)) {
      return {error:'增强模式尚未获准访问本机组件，请在设置中授权'};
    }
    const key=crypto.randomUUID();
    await api.storage.local.set({config:next,revision:key});
    const reuse=pipe && cfg.enabled && next.enabled && next.mode==='auto';
    cfg=next;
    broken=false;
    revision=key;
    if (reuse) await reconcile();
    else await start();
    return read();
  }
  // A preview never writes proxy settings or stores the list of system exceptions.
  async function preview() {
    if (!await api.permissions.contains(grant)) return {kind:'permission'};
    if (pipe && raw) return parseSnapshot(raw);
    return new Promise(resolve=>{
      const port=api.runtime.connectNative(HOST);
      let done=false;
      function finish(result) {
        if (done) return;
        done=true;
        clearTimeout(deadline);
        port.disconnect();
        resolve(result);
      }
      const deadline=setTimeout(()=>finish({kind:'offline'}),timeout);
      port.onMessage.addListener(msg=>finish(parseSnapshot(msg)));
      port.onDisconnect.addListener(()=>{void api.runtime.lastError;finish({kind:'offline'});});
    });
  }
  return {
    init:()=>enqueue(init),
    request:msg=>msg.type==='preview'?preview():enqueue(()=>dispatch(msg)),
    policyChanged:info=>enqueue(async()=>{
      if (!cfg.enabled || info.levelOfControl===OWN) return;
      if (status.kind==='active') await reconcile();
      else if (status.kind==='conflict' && eligible(await get())) await start();
    }),
    permissionLost:()=>enqueue(async()=>{
      if (cfg.enabled && cfg.mode==='auto') await start();
    })
  };
}
