const labels={
  active:'直连规则已生效',paused:'跟随原有设置',invalid:'保存的配置无法读取',
  conflict:'浏览器代理由其他设置控制',unsupported:'暂不支持当前代理',
  // #if companion
  covered:'系统已覆盖所选规则',checking:'正在读取代理',incompatible:'组件协议不兼容',
  off:'系统代理已关闭',offline:'本机组件未连接',permission:'需要本机通信授权',
  // #endif
  error:'代理规则未能生效',stuck:'请在扩展管理中手动停用 Rivu',empty:'配置中没有直连规则'
};
const reasons={
  automatic:'检测到自动代理或 PAC 脚本',topology:'仅支持已适配的本机代理结构',
  listener:'未识别到受支持的监听程序',exceptions:'例外条目不兼容或超过上限',read:'读取代理设置失败'
};
export const label=s=>labels[s.kind]??'状态未知';
export const detail=s=>reasons[s.reason]??({
  active:
    // #if companion
    s.adapter!=='manual'?'保留系统例外，并跟踪本机代理变化。':
    // #endif
    '固定端口无法自动跟踪变化，代理停止时请暂停。',
  paused:'Rivu 没有修改当前代理。',invalid:'请在设置中重新配置并保存。',
  conflict:'请检查组织策略、PAC 或其他代理扩展。',
  // #if companion
  covered:'已释放扩展的代理设置。',checking:'正在等待首次快照。',
  off:'已跟随系统，流量可能直接连接。',offline:'请确认已安装匹配的 Rivu 组件，再重新检查。',
  permission:'请在设置中选择自动识别并授权。',incompatible:'请检查扩展和本机组件版本。',
  // #endif
  stuck:'撤销代理失败，请检查 Edge 设置。',error:'请检查控制权后重试。'
}[s.kind]??'请核对代理配置。');
