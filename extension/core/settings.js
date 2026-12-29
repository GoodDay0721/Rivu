import {normalizeList,port} from './rules.js';

export function defaults() {
  return {
    version:1, enabled:false, mode:'manual', port:null, selected:'campus',
    profiles:[
      {id:'campus',name:'浙江大学',rules:['zju.edu.cn','*.zju.edu.cn']},
      {id:'custom',name:'自定义',rules:[]}
    ]
  };
}

const modes=[
  'manual',
  // #if companion
  'auto',
  // #endif
];
export function validate(input) {
  if (input?.version!==1 || typeof input.enabled!=='boolean' || !modes.includes(input.mode)) {
    throw new Error('配置格式不受支持，请检查版本');
  }
  if (input.port!==null || (input.enabled && input.mode==='manual')) port(input.port);
  if (!Array.isArray(input.profiles) || !input.profiles.length || input.profiles.length>24) {
    throw new Error('请保留 1 到 24 个配置');
  }
  const ids=new Set(), names=new Set();
  const profiles=input.profiles.map(({id,name,rules})=>{
    if (typeof id!=='string' || !/^[a-z0-9-]{1,48}$/.test(id) || ids.has(id)) throw new Error('配置标识无效');
    if (typeof name!=='string' || !name.trim() || name.trim().length>32 ||
        /[\x00-\x1f\x7f]/.test(name) || names.has(name.trim().toLowerCase())) {
      throw new Error('请为每个配置填写不重复的名称，最多 32 个字符');
    }
    ids.add(id);
    names.add(name.trim().toLowerCase());
    return {id,name:name.trim(),rules:normalizeList(rules)};
  });
  if (!ids.has(input.selected)) throw new Error('请选择一个配置');
  if (input.enabled && !profiles.find(p=>p.id===input.selected).rules.length) throw new Error('启用前至少添加一条直连规则');
  return {version:1,enabled:input.enabled,mode:input.mode,port:input.port,selected:input.selected,profiles};
}
