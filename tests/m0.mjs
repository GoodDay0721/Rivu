import {mkdirSync, writeFileSync, readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {launch, root, id, newProfile} from './edge-driver.mjs';

const probe = '.local/probe';
mkdirSync(probe,{recursive:true});
const {key,permissions,optional_permissions} = JSON.parse(readFileSync('extension/manifest.json'));
writeFileSync(probe+'/manifest.json',JSON.stringify({
  key,permissions,optional_permissions,manifest_version:3,version:'0.0.1',name:'Rivu isolated test'
}));
writeFileSync(probe+'/test.html','<!doctype html><title>Rivu API test</title>');
const profile = newProfile();
const get = 'chrome.proxy.settings.get({incognito:false})';
for (const phase of ['write','clear','verify']) {
  const session = await launch(probe, profile);
  try {
    const {js} = await session.page(root+'test.html');
    assert.equal(await js('chrome.runtime.id'),id);
    assert.equal(await js('chrome.permissions.contains({permissions:["nativeMessaging"]})'),false);
    assert.deepEqual(await js('chrome.runtime.getManifest().optional_permissions'),['nativeMessaging']);
    const before = await js(get);
    console.log(phase, before.levelOfControl, before.value.mode);
    if (phase === 'write') {
      assert.equal(before.value.mode,'system');
      assert.equal(before.levelOfControl,'controllable_by_this_extension');
      await js('chrome.proxy.settings.set({scope:"regular_only",value:{mode:"fixed_servers",rules:{singleProxy:{host:"127.0.0.1",scheme:"http",port:32123},bypassList:["*.example.org"]}}})');
      assert.equal((await js(get)).levelOfControl,'controlled_by_this_extension');
    } else if (phase === 'clear') {
      await js('chrome.proxy.settings.clear({scope:"regular_only"})');
      assert.equal((await js(get)).value.mode,'system');
    } else assert.equal(before.value.mode,'system');
  } finally { await session.close(); }
}
console.log('M0 OK');
