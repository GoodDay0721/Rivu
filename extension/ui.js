import {label} from './core/status.js';
export const $=id=>document.getElementById(id);
export async function send(type,payload={}) {
  const reply=await chrome.runtime.sendMessage({type,...payload});
  if (!reply || reply.error) throw new Error(reply?.error || '后台未响应，请刷新后重试');
  return reply;
}
export function watch(render) {
  const port=chrome.runtime.connect({name:'status'});
  port.onMessage.addListener(render);
  port.onDisconnect.addListener(()=>{void chrome.runtime.lastError;});
}
export function paint(el,status) {
  el.textContent=label(status);
  el.dataset.tone=['active','covered'].includes(status.kind)?'ok':
    ['paused','checking','off'].includes(status.kind)?'idle':'warning';
}
export function choices(cfg) {
  $('profiles').replaceChildren(...cfg.profiles.map(p=>new Option(p.name,p.id)));
  $('profiles').value=cfg.selected;
}
