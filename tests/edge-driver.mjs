// Isolated, throwaway Edge session. Node 22.15+ with built-in WebSocket.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export const id = 'bjnpegckepbnjppipgalmghbopibmoje';
export const root = 'chrome-extension://' + id + '/';

export async function until(fn, message = 'Condition timed out', timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const result = await fn();
    if (result) return result;
    await delay(100);
  }
  throw new Error(message);
}

async function connect(url) {
  const socket = new WebSocket(url);
  const closed = new Promise(resolve=>socket.addEventListener('close',resolve,{once:true}));
  const pending = new Map();
  const listeners = new Map();
  let counter = 0;
  socket.onmessage = ({data}) => {
    const {id, result, error, method, params} = JSON.parse(data);
    if (listeners.has(method)) listeners.get(method)(params);
    if (!pending.has(id)) return;
    pending.get(id)(error, result);
    pending.delete(id);
  };
  await new Promise((ok, fail) => {
    socket.onopen = ok;
    socket.onerror = () => fail(new Error('Cannot connect to local Edge test session'));
  });
  socket.onclose = () => {
    for (const cb of pending.values()) cb({message:'Session closed'});
    pending.clear();
  };
  const send = (method, params = {}) => new Promise((ok, fail) => {
    const id = ++counter;
    const timer = setTimeout(() => {
      pending.delete(id);
      fail(new Error('CDP timeout: ' + method));
    }, 15000);
    pending.set(id, (error, result) => {
      clearTimeout(timer);
      if (error) fail(new Error(error.message));
      else ok(result);
    });
    socket.send(JSON.stringify({id, method, params}));
  });
  const js = async expression => {
    const r = await send('Runtime.evaluate', {expression, awaitPromise:true, returnByValue:true, userGesture:true});
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };
  return {send, js, closed, on:(method, listener)=>listeners.set(method,listener), disconnect:()=>socket.close()};
}

export function newProfile() {
  mkdirSync('.local', {recursive:true});
  return mkdtempSync(resolve('.local/edge-'));
}

export async function launch(extension, profile = newProfile(), interactive=false, localFixture=false) {
  const exe = process.env.EDGE_PATH || join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe');
  if (!resolve(profile).startsWith(resolve('.local/edge-'))) throw new Error('Use a test profile only');
  const file = join(profile, 'DevToolsActivePort');
  let old;
  try { old = readFileSync(file,'utf8'); } catch {}
  const proc = spawn(exe, ['--user-data-dir='+profile, '--load-extension='+resolve(extension),
    '--remote-debugging-port=0','--no-first-run','--no-default-browser-check',
    ...(localFixture?['--host-resolver-rules=MAP *.rivu.test 127.0.0.1']:[]),
    '--disable-background-networking','--disable-sync',...(interactive?['--new-window']:['--headless=new']),'about:blank'],
    {windowsHide:!interactive,stdio:'ignore'});
  let browser;
  const close = async () => {
    // Edge can hand the isolated profile to a new process and exit the launcher with 0.
    // Close the actual browser through this profile's own DevTools socket in either case.
    const detached=proc.exitCode!==null;
    const done = detached ? Promise.resolve() : once(proc,'exit');
    if (browser) {
      await browser.send('Browser.close').catch(()=>{});
      await Promise.race([browser.closed,delay(5000,undefined,{ref:false})]);
      if(detached) await delay(650);
    }
    for(let i=0;i<50 && proc.exitCode===null;i++) await delay(100);
    if (proc.exitCode === null) proc.kill();
    await done;
  };
  try {
    const [port, path] = await until(() => {
      if(proc.exitCode !== null && proc.exitCode !== 0) throw new Error('Test Edge exited with code '+proc.exitCode);
      try {
        const value = readFileSync(file,'utf8');
        if (value !== old && value.includes('/devtools/browser/')) return value.trim().split(/\r?\n/);
      } catch {}
    }, 'Edge did not start', 20000);
    browser = await connect('ws://127.0.0.1:'+port+path);
    const list = () => fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json());
    const attach = async match => {
      const t = await until(async ()=>(await list()).find(match),'Missing Edge target');
      return connect(t.webSocketDebuggerUrl);
    };
    const page = async url => {
      const {targetId} = await browser.send('Target.createTarget',{url});
      const tab = await attach(t=>t.id===targetId);
      await until(()=>tab.js("document.readyState==='complete' && location.href!=='about:blank'"));
      return tab;
    };
    return {browser, page, attach, close, list};
  } catch(err) { await close(); throw err; }
}
