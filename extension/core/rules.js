// Pure functions. Only the browser decides which user exceptions to add.
export const LIMIT = 512;
const loopback = '127.0.0.1';
const guarded = /[\s,;@\\\x00-\x1f\x7f]/u;
const invalid = message => { throw new Error(message); };

export function port(value) {
  if (!Number.isInteger(value) || value < 1 || value > 65535) invalid('端口需要是 1 到 65535 之间的整数');
  return value;
}

function ipv4(text) {
  const octets = text.split('.');
  if (octets.length !== 4 || octets.some(p => !/^(0|[1-9]\d{0,2})$/.test(p) || Number(p)>255)) return null;
  return octets.reduce((n, part) => n * 256 + Number(part), 0);
}

export function normalizeRule(input) {
  if (typeof input !== 'string') invalid('请使用文本规则');
  const text = input.trim().toLowerCase().replace(/\.$/, '');
  if (!text || text.length>253 || guarded.test(text)) invalid('规则为空、过长或包含不支持的字符');
  if (text.includes('/')) {
    const [ip,bits,...extra] = text.split('/');
    const n = ipv4(ip);
    if (extra.length || n===null || !/^(?:[1-9]|[12]\d|3[0-2])$/.test(bits)) invalid('请输入 IPv4 网段，例如 192.168.1.0/24，不含网址路径');
    if (n % (2 ** (32 - Number(bits)))) invalid('请使用网段的起始地址，例如 192.168.1.0/24');
    return text;
  }
  if (ipv4(text)!==null) return text;
  const wildcard = text.startsWith('*.');
  const host = wildcard ? text.slice(2) : text;
  const labels = host.split('.');
  if ((wildcard && labels.length<2) || /^(?:\d+|0x[0-9a-f]+)$/.test(labels.at(-1)) ||
      labels.some(p=>!/^([a-z0-9]|[a-z0-9][a-z0-9-]{0,61}[a-z0-9])$/.test(p) || p.startsWith('xn--'))) {
    invalid('只支持主机名、*.域名、IPv4 和 IPv4 网段，不能包含协议、凭据或路径');
  }
  return text;
}

export function normalizeList(items) {
  if (!Array.isArray(items) || items.length>LIMIT) invalid('每个配置最多 512 条规则');
  const seen = new Set();
  items.forEach((item,i)=>{
    try { seen.add(normalizeRule(item)); }
    catch(err){ invalid('第 '+(i+1)+' 条规则：'+err.message); }
  });
  return [...seen];
}

// #if companion
const own = (obj,key) => Object.hasOwn(obj,key);
// Preserve known OS forms verbatim. Never silently discard malformed exceptions.
function systemEntry(s) {
  if (typeof s!=='string' || !s || s.length>LIMIT || guarded.test(s)) return false;
  if (/^<local>$/i.test(s) || s==='::1' || s==='[::1]') return true;
  if (!/^[a-z0-9.*_-]+(\/\d{1,2})?$/i.test(s) || !/[a-z0-9]/i.test(s)) return false;
  if (s.includes('/')) {
    try { return normalizeRule(s)===s; } catch { return false; }
  }
  return !s.includes('..');
}

export function parseSnapshot(raw) {
  if (!raw || raw.v!==1) return {kind:'incompatible'};
  if (raw.kind==='off') return {kind:'off'};
  if (raw.kind==='unsupported') return {kind:'unsupported',
    reason:['automatic','topology','listener','exceptions','read'].includes(raw.reason) ? raw.reason : 'read'};
  if (raw.kind!=='active' || !['boostnet','gnome'].includes(raw.adapter)) return {kind:'incompatible'};
  if (raw.adapter==='gnome' ? (![6268,7897].includes(raw.port) || typeof raw.socks!=='boolean') : own(raw,'socks')) {
    return {kind:'incompatible'};
  }
  try { port(raw.port); } catch { return {kind:'incompatible'}; }
  if (!Array.isArray(raw.bypass) || raw.bypass.length>LIMIT || !raw.bypass.every(systemEntry)) {
    return {kind:'unsupported',reason:'exceptions'};
  }
  return {kind:'active',adapter:raw.adapter,port:raw.port,bypass:[...raw.bypass],socks:raw.socks===true};
}
// #endif

export function plan(settings, raw) {
  const profile = settings.profiles.find(p=>p.id===settings.selected);
  if (!profile) invalid('当前配置不存在');
  const userRules = normalizeList(profile.rules);
  if (settings.mode==='manual') {
    const proxy={scheme:'http',host:loopback,port:port(settings.port)};
    const value={mode:'fixed_servers',rules:{singleProxy:proxy,bypassList:userRules}};
    return {adapter:'manual',port:proxy.port,count:0,added:userRules,kind:'apply',value};
  }
  // #if companion
  if (settings.mode!=='auto') invalid('配置模式无效');
  if (!userRules.length) return {kind:'empty'};
  const source = parseSnapshot(raw);
  if (source.kind!=='active') return source;
  const seen = new Set(source.bypass.map(v=>v.toLowerCase()));
  const added = userRules.filter(rule=>!seen.has(rule));
  const count = source.bypass.length;
  const meta = {adapter:source.adapter,port:source.port,count,added};
  if (!added.length) return {...meta,kind:'covered'};
  if (count+added.length>LIMIT) return {kind:'unsupported',reason:'exceptions'};
  const bypassList = [...source.bypass,...added];
  const proxy = {scheme:'http',host:loopback,port:source.port};
  const rules = source.adapter==='gnome' ?
    {proxyForHttp:{...proxy},proxyForHttps:{...proxy},bypassList} : {singleProxy:proxy,bypassList};
  if (source.socks) rules.fallbackProxy = {...proxy,scheme:'socks5'};
  return {...meta,kind:'apply',value:{mode:'fixed_servers',rules}};
  // #endif
}

export function equivalent(actual,wanted) {
  if (actual?.mode!=='fixed_servers' || wanted?.mode!=='fixed_servers' || !actual.rules || !wanted.rules) return false;
  const a = actual.rules, w = wanted.rules;
  for(const key of ['singleProxy','proxyForHttp','proxyForHttps','proxyForFtp','fallbackProxy']) {
    const x=a[key], y=w[key];
    if (Boolean(x)!==Boolean(y) || (x && (x.host!==y.host || x.port!==y.port || (x.scheme || 'http')!==y.scheme))) return false;
  }
  const entries = a.bypassList ?? [];
  return Array.isArray(entries) && entries.length===w.bypassList.length &&
    w.bypassList.every((rule,i)=>entries[i]===rule);
}

// No DNS lookup: this checks user rules only, not the system, PAC or routing table.
export function matchRule(input,rules) {
  const host = normalizeRule(input);
  if (host.includes('*') || host.includes('/')) invalid('请填写单个主机名或 IPv4 地址');
  const n = ipv4(host);
  return normalizeList(rules).find(rule=>{
    if (rule.startsWith('*.')) return host.endsWith(rule.slice(1));
    if (!rule.includes('/')) return rule===host;
    const [ip,bits]=rule.split('/');
    return n!==null && n>=ipv4(ip) && n<ipv4(ip)+2**(32-Number(bits));
  });
}
