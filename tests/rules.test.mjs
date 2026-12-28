import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeRule,normalizeList,matchRule,parseSnapshot,plan,equivalent} from '../extension/core/rules.js';
import {defaults,validate} from '../extension/core/settings.js';

const samples=JSON.parse(readFileSync(new URL('./fixtures/snapshots.json',import.meta.url)));
const auto={...defaults(),mode:'auto',enabled:true};
const direct=auto.profiles[0].rules;
const win=samples[0].raw;

for(const s of samples) test(s.label,()=>{
  const p=plan(auto,s.raw);
  assert.equal(p.kind,s.expected);
  if (p.kind!=='apply') return;
  const r=p.value.rules;
  assert.equal((r.singleProxy??r.proxyForHttps).port,s.raw.port);
  assert.equal((r.singleProxy??r.proxyForHttp).host,'127.0.0.1');
  assert.equal(r.fallbackProxy?.scheme,s.raw.socks?'socks5':undefined);
  assert.deepEqual(r.bypassList,[...s.raw.bypass,...direct]);
  assert.ok(equivalent(p.value,structuredClone(p.value)));
});

test('normalize domains, reject malformed input and URL-like strings',()=>{
  assert.deepEqual(normalizeList(['  X.y. ','X.Y','*.Example.org']),['x.y','*.example.org']);
  for(const input of ['',' . ','*','*.com','..','a..b','<local>','<-loopback>','user:pass@foo','http://foo','example.org/p','a#b','x;y','a,b','?','/24','10.0.0.1/8','0.0.0.0/0','999.1.2.3','001.2.3.4','127.1','0x7f000001','::1','xn--abc.com','x'.repeat(64)]) {
    assert.throws(()=>normalizeRule(input),undefined,input);
  }
  assert.throws(()=>normalizeList(Array(513).fill('example.org')));
});

test('diagnose only user rules, respect exact and wildcard boundaries',()=>{
  for(const host of ['zju.edu.cn','COURSE.ZJU.EDU.CN.','a.b.zju.edu.cn']) assert.ok(matchRule(host,direct));
  for(const host of ['fakezju.edu.cn','zju.edu.cn.example.org','example.com']) assert.equal(matchRule(host,direct),undefined);
  assert.equal(matchRule('zju.edu.cn',['*.zju.edu.cn']),undefined);
  assert.throws(()=>matchRule('*.zju.edu.cn',direct));
});

test('IP range includes the first and last literal but performs no DNS lookup',()=>{
  const rules=['192.168.12.0/24'];
  for(const host of ['192.168.12.0','192.168.12.255']) assert.ok(matchRule(host,rules));
  for(const host of ['192.168.13.0','nas.local']) assert.equal(matchRule(host,rules),undefined);
  assert.equal(matchRule('255.255.255.255',['255.255.255.255/32']),'255.255.255.255/32');
});

test('switch away from a profile already covered by the OS and back',()=>{
  const raw=samples[1].raw;
  const cfg=structuredClone(auto);
  cfg.profiles[1].rules=['nas.example.org'];
  cfg.selected='custom';
  assert.deepEqual(plan(cfg,raw).value.rules.bypassList,[...raw.bypass,'nas.example.org']);
  cfg.selected='campus';
  assert.equal(plan(cfg,raw).kind,'covered');
  assert.deepEqual(plan(cfg,win).value.rules.bypassList,[...win.bypass,...direct]);
  assert.equal(raw.bypass.length,3);
});

test('manual is independent from native, preserves no hidden proxy state',()=>{
  const cfg=validate({...auto,mode:'manual',port:5501});
  assert.deepEqual(plan(cfg,win).value.rules,{singleProxy:{scheme:'http',host:'127.0.0.1',port:5501},bypassList:direct});
  assert.ok(!defaults().enabled);
  assert.equal(defaults().port,null);
  for(const port of [null,-1,0,65536,1.5,'90',NaN]) assert.throws(()=>validate({...cfg,port}));
});

test('reject invalid, missing, oversized, or ambiguous native data',()=>{
  for(const entry of [null,{}, {...win,adapter:'unknown'}, {...win,socks:true}, {...win,kind:'ready'},
    {...win,adapter:'gnome',socks:false}, {...win,port:0},{...win,port:'1'}, {...win,port:65536},
    ...[['url;*'],['<bad>'],['*'],['x y'],['a'.repeat(513)],['a@b'],[''],[123],null,Array(513).fill('x')].map(bypass=>({...win,bypass}))]){
    assert.notEqual(parseSnapshot(entry).kind,'active');
    assert.equal(plan(auto,entry).value,undefined);
  }
  assert.equal(plan(auto,{...win,bypass:Array(511).fill('localhost')}).kind,'unsupported');
});

test('settings validate saved data, no arbitrary fields or empty active profile',()=>{
  assert.deepEqual(validate({...defaults(),token:'ignore'}),defaults());
  const cfg=defaults();
  for(const bad of [{version:2},{profiles:[]},{profiles:[...cfg.profiles,...cfg.profiles]},
    {selected:'missing'},{enabled:true,mode:'auto',selected:'custom'},{mode:'pac'}]) assert.throws(()=>validate({...cfg,...bad}));
});

test('readback comparison rejects changed server, order or extra proxy',()=>{
  const desired=plan(auto,win).value;
  for (const change of [{singleProxy:{}},{proxyForFtp:{}},{bypassList:[...desired.rules.bypassList].reverse()}]) {
    assert.equal(equivalent({...desired,rules:{...desired.rules,...change}},desired),false);
  }
});
