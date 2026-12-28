import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createController,HOST} from '../extension/core/controller.js';
import {defaults} from '../extension/core/settings.js';
import {setTimeout as wait} from 'node:timers/promises';

const system={value:{mode:'system'},levelOfControl:'controllable_by_this_extension'};
const active={v:1,kind:'active',adapter:'boostnet',port:5001,bypass:['localhost']};
const auto={...defaults(),enabled:true,mode:'auto'};
const manual={...defaults(),enabled:true,port:5002};

function fixture(config,grant=true,timeout=5000,backoffs=[]) {
  let saved={config}, info=system;
  const ports=[],logs=[],history=[];
  const event=()=>{let callback;return {addListener:f=>callback=f,emit:(...args)=>callback(...args)};};
  const api={
    permissions:{contains:async()=>grant},
    storage:{local:{get:async()=>saved,set:async v=>{saved=v;}}},
    proxy:{settings:{
      get:async()=>info,
      set:async({scope,value})=>{
        assert.equal(scope,'regular_only');
        info={value,levelOfControl:'controlled_by_this_extension'};
        logs.push('apply');
      },
      clear:async({scope})=>{
        assert.equal(scope,'regular_only');
        if (info.levelOfControl==='controlled_by_this_extension') info=system;
        logs.push('clear');
      }
    }},
    runtime:{connectNative(name){
      assert.equal(name,HOST);
      const port={onDisconnect:event(),onMessage:event(),disconnect(){this.disconnected=true;}};
      ports.push(port);return port;
    }}
  };
  const c=createController(api,r=>history.push(r.status.kind),timeout,backoffs);
  const read=()=>c.request({type:'read'});
  const save=async settings=>c.request({type:'save',revision:(await read()).revision,settings});
  return {c,api,read,save,ports,logs,history,get:()=>info,store:()=>saved,
    change:data=>{info=data;return c.policyChanged(data);},
    setGrant:b=>{grant=b;},
    send:async msg=>{ports.at(-1).onMessage.emit(msg);return (await read()).status.kind;}};
}

test('clean profile stays paused, no native host launched, no implicit approval',async()=>{
  const f=fixture(undefined,false);
  await f.c.init();
  assert.equal((await f.read()).status.kind,'paused');
  assert.ok((await f.save(auto)).error);
  assert.equal(f.ports.length,0);
  assert.deepEqual(f.logs,[]);
});
test('manual mode survives ungranted native permission, stale writes rejected',async()=>{
  const f=fixture(undefined,false);
  await f.c.init();
  const before=await f.read();
  await f.save(manual);
  assert.ok((await f.c.request({type:'save',revision:before.revision,settings:auto})).error);
  assert.equal(f.get().value.rules.singleProxy.port,5002);
  await f.save(defaults());
  assert.deepEqual(f.get(),system);
  assert.equal(f.ports.length,0);
});
test('track port changes; ready, unsupported and off release; never persist original list',async()=>{
  const f=fixture(auto);
  await f.c.init();
  assert.equal(await f.send(active),'active');
  await f.send(active);
  assert.deepEqual(f.logs,['apply']);
  await f.send({...active,port:5003});
  assert.equal(f.get().value.rules.singleProxy.port,5003);
  assert.ok(!JSON.stringify(f.store()).includes('localhost'));
  assert.equal(await f.send({...active,bypass:auto.profiles[0].rules}),'covered');
  assert.deepEqual(f.get(),system);
  for(const kind of ['off','unsupported']){
    await f.send(active);
    assert.equal(await f.send({v:1,kind}),kind);
    assert.deepEqual(f.get(),system);
  }
});
test('component disconnect releases and ignores late snapshots',async()=>{
  const f=fixture(auto);
  await f.c.init();
  await f.send(active);
  f.ports[0].onDisconnect.emit();
  assert.equal(await f.send(active),'offline');
  assert.deepEqual(f.get(),system);
  await f.c.request({type:'retry'});
  f.ports[0].onMessage.emit(active);
  assert.equal((await f.read()).status.kind,'checking');
  await f.send({v:2,kind:'active'});
  assert.deepEqual(f.get(),system);
  await f.save(defaults());
  assert.equal(await f.send(active),'paused');
});
test('auto worker restart drops stale extension settings before first snapshot', async()=>{
  const f=fixture(auto);
  await f.c.init();await f.send(active);
  await f.c.init();
  assert.deepEqual(f.get(),system);
  assert.equal((await f.read()).status.kind,'checking');
  await f.send(active);
  f.setGrant(false);
  await f.c.permissionLost();
  assert.deepEqual(f.get(),system);
  assert.equal((await f.read()).status.kind,'permission');
});
test('unreadable config is not applied; unsupported rules refused',async()=>{
  const f=fixture({...manual,version:10});
  await f.c.init();
  assert.equal((await f.read()).status.kind,'invalid');
  assert.ok((await f.save({...manual,profiles:[]})).error);
  assert.deepEqual(f.logs,[]);
});
test('browser policies, competing extensions and external PAC win',async()=>{
  const f=fixture(manual);
  await f.c.init();
  for(const levelOfControl of ['not_controllable','controlled_by_other_extensions','controllable_by_this_extension']){
    const other={levelOfControl,value:{mode:'pac_script'}};
    await f.change(other);
    assert.equal((await f.read()).status.kind,'conflict');
    assert.deepEqual(f.get(),other);
    await f.change(system);
    assert.equal((await f.read()).status.kind,'active');
  }
});
test('timeout and preview leave browser settings alone',async()=>{
  const f=fixture(auto,true,20);
  await f.c.init();
  await wait(45);
  assert.equal((await f.read()).status.kind,'offline');
  const preview=f.c.request({type:'preview'});
  await wait(1);
  f.ports.at(-1).onMessage.emit(active);
  assert.equal((await preview).port,5001);
  assert.ok(f.ports.at(-1).disconnected);
  assert.deepEqual(f.logs,[]);
});
test('silent proxy write failure cannot publish success',async()=>{
  const f=fixture(manual);
  f.api.proxy.settings.set=async()=>{};
  await f.c.init();
  assert.equal((await f.read()).status.kind,'error');
});
test('OS changes after pause cannot restore old proxy',async()=>{
  const f=fixture(auto);
  await f.c.init();
  await f.send(active);
  await f.save({...auto,enabled:false});
  assert.equal(await f.send({...active,port:5101}),'paused');
  assert.deepEqual(f.get(),system);
});

test('bounded retries accept a replacement snapshot, never resurrect after pause',async()=>{
  const f=fixture(auto,true,200,[10,20]);
  await f.c.init();
  await f.send(active);
  f.ports[0].onDisconnect.emit();
  assert.equal((await f.read()).status.kind,'offline');
  assert.deepEqual(f.get(),system);
  await wait(25);
  assert.equal(f.ports.length,2);
  assert.equal(await f.send({...active,port:5555}),'active');
  assert.equal(f.get().value.rules.singleProxy.port,5555);
  f.ports[1].onDisconnect.emit();
  await f.save(defaults());
  await wait(40);
  assert.equal(f.ports.length,2);
  assert.deepEqual(f.get(),system);
});

test('repeated host crashes stop after the configured retry budget',async()=>{
  const f=fixture(auto,true,200,[8]);
  await f.c.init();
  for (let i=0;i<2;i++) {
    assert.equal(await f.send(active),'active');
    f.ports.at(-1).onDisconnect.emit();
    await f.read();
    await wait(30);
  }
  assert.equal(f.ports.length,2);
  assert.equal((await f.read()).status.kind,'offline');
  assert.deepEqual(f.get(),system);
});

test('invalid native packet releases an earlier setting',async()=>{
  const f=fixture(auto);
  await f.c.init();
  await f.send(active);
  assert.equal(await f.send(null),'incompatible');
  assert.deepEqual(f.get(),system);
});
