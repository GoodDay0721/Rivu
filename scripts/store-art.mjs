// Original vector artwork and screenshots of a disposable Edge profile.
// Run at the repository root on Windows. No personal pages or OS proxy snapshots.
import {writeFileSync, mkdirSync} from 'node:fs';
import {launch,root,until} from '../tests/edge-driver.mjs';
const dir='docs/store/assets';
mkdirSync(dir,{recursive:true});
const edge=await launch('extension');
const mark=`<svg width="128" height="128" viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="m" x2=".85" y2="1"><stop stop-color="#0d8d76"/><stop offset="1" stop-color="#05424a"/></linearGradient></defs>
<rect width="124" height="124" x="2" y="2" rx="28" fill="url(#m)"/>
<g fill="none" stroke-width="15" stroke-linecap="round"><path d="M30 92C74 92 58 35 97 35" stroke="#96f7bd"/><path d="M30 36C67 36 57 92 97 92" stroke="white"/></g></svg>`;
async function size(tab,width,height) {
  await tab.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
}
async function capture(tab,name){
  await tab.js('document.fonts.ready.then(()=>true)');
  await tab.js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
  const {data}=await tab.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  writeFileSync(dir+'/'+name+'.png',Buffer.from(data,'base64'));
}
function promo(small) {
  const width=small?440:1400, height=small?280:560;
  const tracks=Array.from({length:17},(_,i)=>{
    const y=i*9, x=i*5;
    return `<path d="M 340 ${640+y} C 820 ${455+y} ${787+x} ${-125+y} 1480 ${-65+y}"/>`;
  }).join('');
  const art=`<svg viewBox="0 0 1400 560" preserveAspectRatio="xMidYMid slice" style="position:absolute;inset:0;width:100%;height:100%">
    <defs><linearGradient id="river" x1="0" y1=".5" x2="1" y2=".3"><stop stop-color="#0b5055"/><stop offset="1" stop-color="#8cefc3"/></linearGradient>
    <pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#b5fee3" opacity=".26"/></pattern></defs>
    <rect x="630" width="770" height="560" fill="url(#dots)"/>
    <g fill="none" stroke="url(#river)" opacity=".5" stroke-width="1.6">${tracks}</g>
    <path d="M540 610 C820 630 820 90 1510 75" fill="none" stroke="#a9f8c8" stroke-width="10"/>
    <path d="M540 610 C820 630 820 100 1500 481" fill="none" stroke="#fff" stroke-width="10"/>
    <g fill="#073e42" stroke-width="9"><circle cx="1120" cy="161" r="20" stroke="#a9f8c8"/><circle cx="1224" cy="362" r="20" stroke="#fff"/></g>
  </svg>`;
  return {width,height,body:`<div class="tile">${art}
    <div class="type"><div class="brand">${mark}<b>Rivu</b></div>
    <div class="title">指定网站直连<br>本机代理照常用</div>
    </div></div>
    <style>.tile{position:relative;width:100%;height:100%;overflow:hidden;background:radial-gradient(ellipse at 84% 42%,#0b6661,#073c43 55%,#052d37)}
    .type{position:absolute;left:${small?25:97}px;top:${small?39:95}px}
    .brand{display:flex;gap:${small?9:18}px;align-items:center;font:700 ${small?40:76}px/1 'Segoe UI',sans-serif;letter-spacing:-.045em;color:#fff}
    .brand svg{width:${small?48:88}px;height:auto}
    .title{margin-top:${small?30:55}px;font:700 ${small?26:59}px/1.45 'Microsoft YaHei',sans-serif;color:white;letter-spacing:.015em}
    ${small?'.tile>svg{left:60px!important}':''}</style>`};
}
try {
  const art=await edge.page('data:text/html,art');
  for (const [name,{body,width,height}] of [
    ['logo',{body:mark.replaceAll('="128"','="300"'),width:300,height:300}],
    ['tile-small',promo(true)],['tile-large',promo(false)]]) {
    await size(art,width,height);
    const {frameTree}=await art.send('Page.getFrameTree');
    await art.send('Page.setDocumentContent',{frameId:frameTree.frame.id,html:'<!doctype html><meta charset="utf-8"><style>body{margin:0;height:100vh;overflow:hidden}</style>'+body});
    if (name==='logo') await art.send('Emulation.setDefaultBackgroundColorOverride',{color:{r:0,g:0,b:0,a:0}});
    await capture(art,name);
  }
  const page=await edge.page(root+'settings.html');
  await size(page,1280,800);
  await until(()=>page.js('document.querySelectorAll("option").length===2'));
  await page.js(`const f=id=>document.getElementById(id);const input=(id,value)=>{f(id).value=value;f(id).dispatchEvent(new Event('input'));}; input('port','8080'); input('host','course.zju.edu.cn'); f('check').click()`);
  await capture(page,'01-setup');
  await page.js(`f('add').click();input('name','家庭网络');input('rules','nas.home\\n192.168.1.0/24');f('pause').click()`);
  await until(()=>page.js('document.querySelector("#heading").textContent==="分流设置"'));
  await page.js(`input('host','192.168.1.26'); f('check').click();document.activeElement.blur()`);
  await capture(page,'02-profiles');
  await page.js('document.querySelector("[value=auto]").click()');
  await capture(page,'03-auto');
} finally {await edge.close();}
