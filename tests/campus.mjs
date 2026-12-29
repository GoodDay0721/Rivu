import assert from 'node:assert/strict';
import {isIP} from 'node:net';
import {until} from './edge-driver.mjs';

const nonlocal=ip=>typeof ip==='string' && isIP(ip)>0 && !/^(127\.|::1$|::ffff:127\.)/i.test(ip);

// Only called when --campus is explicitly selected. No personal browser profile or account.
export async function testCampus(edge) {
  const browser=await edge.page('data:text/plain,isolated');
  await browser.send('Network.enable');
  let trace=[];
  browser.on('Network.responseReceived',({type,response})=>{
    if (type==='Document') trace.push({host:new URL(response.url).hostname,status:response.status,ip:response.remoteIPAddress});
  });
  for(const hostname of ['course.zju.edu.cn','classroom.zju.edu.cn','example.com']) {
    trace=[];
    const result=await browser.send('Page.navigate',{url:'https://'+hostname+'/'});
    assert.ok(!result.errorText,result.errorText);
    await until(()=>trace.some(t=>t.host===hostname),'No document response');
    const record=trace.find(t=>t.host===hostname);
    const local=record.ip==='127.0.0.1';
    assert.ok(local || nonlocal(record.ip),'Expected a known remote address');
    console.log(hostname,record.status,local?'loopback proxy':'non-loopback');
    assert.equal(record.status,200);
    assert.equal(local,hostname==='example.com');
    if(hostname==='classroom.zju.edu.cn') {
      await until(()=>trace.some(t=>t.host==='zjuam.zju.edu.cn' && t.status===200 && nonlocal(t.ip)),'SSO page unavailable');
      console.log('SSO reached');
    }
  }
}
