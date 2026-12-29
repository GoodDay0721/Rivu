import {createController} from './core/controller.js';
import {label} from './core/status.js';

const pages=new Set(['settings.html','popup.html'].map(path=>chrome.runtime.getURL(path)));
const watchers=new Set();
const controller=createController(chrome,snapshot=>{
  const {kind}=snapshot.status;
  const good=['active','covered'].includes(kind);
  const warning=!good && !['paused','checking','off'].includes(kind);
  chrome.action.setBadgeBackgroundColor({color:warning?'#9F411A':'#05685E'});
  chrome.action.setBadgeText({text:good?'ON':warning?'!':''});
  chrome.action.setTitle({title:'Rivu · '+label(snapshot.status)});
  for (const port of watchers) {
    try { port.postMessage(snapshot); } catch { watchers.delete(port); }
  }
});
const allowed=sender=>sender.id===chrome.runtime.id && pages.has(sender.url);
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
  if (!allowed(sender) || !msg || typeof msg!=='object') return;
  controller.request(msg).then(respond,()=>respond({error:'操作未完成，请检查代理设置并重试'}));
  return true;
});
chrome.runtime.onConnect.addListener(port=>{
  if (port.name!=='status' || !allowed(port.sender)) return port.disconnect();
  watchers.add(port);
  port.onDisconnect.addListener(()=>watchers.delete(port));
});
chrome.proxy.settings.onChange.addListener(info=>controller.policyChanged(info));
// #if companion
chrome.permissions.onRemoved.addListener(event=>{
  if (event.permissions?.includes('nativeMessaging')) controller.permissionLost();
});
// #endif
// Wake the worker on a fresh browser start even when no extension page is open.
chrome.runtime.onStartup.addListener(()=>{});
chrome.runtime.onInstalled.addListener(()=>{});
controller.init();
