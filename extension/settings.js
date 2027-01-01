import {$,send,watch,paint,choices} from './ui.js';
import {defaults,validate} from './core/settings.js';
import {matchRule,normalizeList} from './core/rules.js';
// #if companion
import {plan} from './core/rules.js';
// #endif
import {detail} from './core/status.js';

let draft, saved, revision, preview;
const current=()=>draft.profiles.find(p=>p.id===draft.selected);
function feedback(text,error=false) {
  $('feedback').textContent=text;
  $('feedback').classList.toggle('error',error);
}
function refresh() {
  const selected=current();
  $('count').textContent=selected.rules.length+' 条';
  let method='手动代理';
  // #if companion
  if (draft.mode==='auto') method='自动识别';
  // #endif
  $('summary').textContent=(selected.name||'未命名')+' · '+method;
  $('diff').textContent='';
  $('result').textContent='只检查当前配置草稿，不发起网络请求。';
  // #if companion
  if (draft.mode==='auto' && preview?.kind==='active') {
    try {
      const sample={...preview,v:1};
      if (sample.adapter==='boostnet') delete sample.socks;
      const p=plan(draft,sample);
      $('diff').textContent=p.kind==='covered'?'现有例外已包含全部条目。':
        p.added?.length?'将新增 '+p.added.join('、'):detail(p);
    } catch(err) { $('diff').textContent=err.message; }
  }
  // #endif
}
function draw() {
  choices(draft);
  const profile=current();
  $('name').value=profile.name;
  $('rules').value=profile.rules.join('\n');
  $('port').value=draft.port??'';
  $('remove').disabled=draft.profiles.length===1;
  $('add').disabled=draft.profiles.length>=24;
  // #if companion
  for(const input of document.querySelectorAll('[name=mode]')) input.checked=input.value===draft.mode;
  $('auto').hidden=draft.mode!=='auto';
  $('manual').hidden=draft.mode!=='manual';
  // #endif
  refresh();
}
function load(snapshot) {
  saved=snapshot.settings;
  draft=structuredClone(saved);
  revision=snapshot.revision;
  $('heading').textContent=revision==='initial'?'设置你的第一条直连规则':'分流设置';
  $('intro').textContent=revision==='initial'?
    '先设置本机代理，再核对要直连的地址。点击「保存并启用」后，设置将应用于当前 Edge 配置的所有普通窗口。':
    '指定地址会跳过浏览器代理。切换 Wi-Fi 后规则仍会生效，出校或离家时请检查当前配置。';
  paint($('status'),snapshot.status);
  draw();
}
function edit() {
  current().name=$('name').value;
  current().rules=$('rules').value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  draft.port=$('port').value.trim()||null;
  $('profiles').selectedOptions[0].text=current().name||'未命名';
  feedback('草稿尚未应用。切换网络后，已启用的规则仍会生效。');
  refresh();
}
function candidate(enabled) {
  const cfg=structuredClone(draft);
  cfg.enabled=enabled;
  if (cfg.port!==null) {
    if (!/^[1-9]\d{0,4}$/.test(String(cfg.port))) {
      if (cfg.mode==='manual') throw new Error('请输入有效的本机 HTTP 代理端口');
      cfg.port=null;
    } else cfg.port=Number(cfg.port);
  }
  return validate(cfg);
}
// #if companion
const grant={permissions:['nativeMessaging']};
function clearPreview() {
  preview=null;
  $('original').hidden=true;
  $('origins').textContent='';
  $('previewResult').textContent='';
  $('diff').textContent='';
}
async function renderGrant() {
  const granted=await chrome.permissions.contains(grant);
  $('preview').textContent=granted?'预览现有例外':'授权并预览现有例外';
  $('revoke').hidden=!granted;
  if (!granted) clearPreview();
}
async function permission() {
  if (!await chrome.permissions.request(grant)) throw new Error('未授权，已保留当前配置。仍可使用手动模式。');
  await renderGrant();
}
// #endif
async function save(enabled) {
  try {
    const settings=candidate(enabled);
    // #if companion
    if (enabled && settings.mode==='auto') await permission();
    // #endif
    const reply=await send('save',{settings,revision});
    load(reply);
    feedback('配置已保存。'+detail(reply.status),!['active','paused','checking','covered'].includes(reply.status.kind));
  } catch(err){ feedback(err.message,true); }
}

const init=async()=>{
  $('version').textContent=chrome.runtime.getManifest().version;
  // #if companion
  const {os}=await chrome.runtime.getPlatformInfo();
  const supported=['win','linux'].includes(os);
  const label=os==='win'?'Windows 11 x64 的 BoostNet':os==='linux'?'Ubuntu GNOME 的手动本机代理':'当前平台';
  $('support').textContent=supported?
    '支持 '+label+'。另装组件并授权后，可预览端口和原有例外，不改变代理。':
    '当前平台尚无本机组件，请使用手动填写。';
  $('guide').hidden=$('preview').disabled=!supported;
  $('guide').href+='/blob/main/'+(os==='win'?'docs/Windows-Preview.md':'native/linux/README.md');
  document.querySelector('[value="auto"]').disabled=!supported;
  chrome.permissions.onRemoved.addListener(()=>renderGrant());
  chrome.permissions.onAdded.addListener(()=>renderGrant());
  await renderGrant();
  // #endif
  load(await send('read'));
  watch(snapshot=>{
    paint($('status'),snapshot.status);
    // #if companion
    if (snapshot.revision===revision && draft.mode==='auto' && saved.enabled) {
      feedback(detail(snapshot.status),!['active','checking','covered'].includes(snapshot.status.kind));
    }
    // #endif
  });
  for(const id of ['name','rules','port']) $(id).oninput=edit;
  // #if companion
  for(const input of document.querySelectorAll('[name=mode]')) input.onchange=()=>{
    clearPreview();
    draft.mode=input.value;
    draw();
    feedback('点击保存后更改才会生效。');
  };
  // #endif
  $('profiles').onchange=()=>{
    draft.selected=$('profiles').value;
    draw();
    feedback('点击保存后切换当前配置。');
  };
  $('add').onclick=()=>{
    const id=crypto.randomUUID();
    let n=draft.profiles.length+1;
    while(draft.profiles.some(p=>p.name==='配置 '+n)) n++;
    draft.profiles.push({id,name:'配置 '+n,rules:[]});
    draft.selected=id;
    draw();
    $('name').select();
  };
  $('remove').onclick=()=>{
    draft.profiles=draft.profiles.filter(p=>p.id!==draft.selected);
    draft.selected=draft.profiles[0].id;
    draw();
    feedback('已从草稿中移除。保存前可以撤销。');
  };
  $('campus').onclick=()=>{
    current().rules=[...new Set([...current().rules,...defaults().profiles[0].rules])];
    draw();
    feedback('已在当前草稿中添加浙大根域和全部子域。');
  };
  $('undo').onclick=async()=>{
    try { load(await send('read')); feedback('已恢复最近保存的配置。'); }
    catch(err) {feedback(err.message,true);}
  };
  $('check').onclick=()=>{
    try {
      const found=matchRule($('host').value,normalizeList(current().rules));
      $('result').textContent=found?'命中 '+found+'，预计直连。':'未命中草稿，仍需考虑系统和浏览器例外。';
    } catch(err) { $('result').textContent=err.message; }
  };
  $('host').onkeydown=e=>{if(e.key==='Enter') $('check').click();};
  // #if companion
  $('revoke').onclick=async()=>{
    try {
      const latest=await send('read');
      if (latest.settings.enabled && latest.settings.mode==='auto') {
        const paused=await send('save',{settings:{...latest.settings,enabled:false},revision:latest.revision});
        if (revision===latest.revision) {saved=paused.settings;revision=paused.revision;}
      }
      await chrome.permissions.remove(grant);
      await renderGrant();
      if (await chrome.permissions.contains(grant)) throw new Error('未能撤销授权，请检查扩展管理页面。');
      feedback('已撤销本机通信授权。手动模式仍可使用。');
    } catch(err){feedback(err.message,true);}
  };
  $('preview').onclick=async()=>{
    clearPreview();
    try {
      await permission();
      $('previewResult').textContent='正在读取本机代理…';
      const result=await send('preview');
      if (!await chrome.permissions.contains(grant) || draft.mode!=='auto') return;
      preview=result;
      $('previewResult').textContent=preview.kind==='active'?
        '本机端口 '+preview.port+' · 原有例外 '+preview.bypass.length+' 条':detail(preview);
      if(preview.kind==='active'){
        $('origins').textContent=preview.bypass.join('\n')||'暂无例外';
        $('original').hidden=false;
      }
    } catch(err){ $('previewResult').textContent=err.message; }
    refresh();
  };
  // #endif
  $('apply').onclick=()=>save(true);
  $('pause').onclick=()=>save(false);
};
init().catch(err=>feedback(err.message,true));
