import {$,choices,paint,send,watch} from './ui.js';
import {detail} from './core/status.js';

let last;
function preview() {
  const profile=last.settings.profiles.find(p=>p.id===$('profiles').value);
  $('rules').textContent=profile.rules.join(' · ')||'未添加规则';
  $('use').hidden=profile.id===last.settings.selected;
  $('use').disabled=!profile.rules.length;
}
function render(snapshot) {
  last=snapshot;
  const {settings:cfg,status:s}=snapshot;
  const fresh=snapshot.revision==='initial' && !cfg.enabled;
  $('welcome').hidden=!fresh;
  $('controls').hidden=fresh;
  paint($('state'),s);
  $('current').textContent=cfg.profiles.find(p=>p.id===cfg.selected).name;
  $('toggle').setAttribute('aria-checked',String(cfg.enabled));
  $('toggle').disabled=false;
  $('address').textContent=cfg.port?'127.0.0.1:'+cfg.port:'尚未配置端口';
  // #if companion
  if (cfg.mode==='auto') {
    $('address').textContent=s.port?'127.0.0.1:'+s.port+' · '+s.count+' 条原有例外':'自动识别';
  }
  // #endif
  $('hint').textContent=detail(s);
  $('retry').hidden=!cfg.enabled || ['active','covered','checking'].includes(s.kind);
  choices(cfg);
  preview();
}
async function invoke(type,data) {
  $('feedback').textContent='';
  try { render(await send(type,data)); }
  catch(err){ $('feedback').textContent=err.message; }
}
function change(enabled,selected) {
  const settings={...last.settings,enabled,selected};
  if (enabled && ((!settings.port && settings.mode==='manual') || !settings.profiles.find(p=>p.id===selected).rules.length)) {
    return chrome.runtime.openOptionsPage();
  }
  return invoke('save',{settings,revision:last.revision});
}
$('toggle').onclick=()=>change(!last.settings.enabled,last.settings.selected);
$('use').onclick=()=>change(true,$('profiles').value);
$('profiles').onchange=preview;
$('retry').onclick=()=>invoke('retry');
$('open').onclick=()=>chrome.runtime.openOptionsPage();
$('setup').onclick=$('open').onclick;
watch(render);
invoke('read');
