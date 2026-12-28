# Rivu · Ubuntu / GNOME 开发交接

[公开仓库](https://github.com/GoodDay0721/Rivu) · [完整计划](https://github.com/GoodDay0721/Rivu/blob/main/docs/Rivu-Development-Plan.md) · [ZJU-Edge 参考实现](https://github.com/GoodDay0721/ZJU-Edge/tree/7c6b45109154f76e2e544d4821a2e5f53ec02d74)

## 任务边界

你负责 M4，目标 Ubuntu 24.04 + GNOME + Edge Stable。共用仓库 extension/ 的浏览器端、配置、规则和状态页。不另建清单、公钥、弹窗或学校规则。分支建议 feature/linux-gnome，新增 native/linux/、对应测试及 Linux 安装说明。提交 PR 前与主分支协议样例对齐。请不要修改当前 ZJU-Edge 安装、用户真实 GSettings 或 Windows 适配器。

## 本机消息 v1

- 开发主机名 io.github.goodday0721.rivu_dev，扩展来源仅允许 chrome-extension://bjnpegckepbnjppipgalmghbopibmoje/ 。注册清单和程序首个参数都校验来源。正式版另配商店 ID。
- 标准输出仅为本机消息帧。4 字节本机字节序的无符号长度，后跟 UTF-8 JSON，单帧正文不超过 900000 字节。启动立即发一次，以后只在状态变化时发送。标准输入关闭时退出。无需接收命令，不打开网络端口。
- 正常示例

      {"v":1,"kind":"active","adapter":"gnome","port":6268,"socks":true,"bypass":["localhost","*.example.org","10.0.0.0/8"]}

- 关闭示例为 {"v":1,"kind":"off"}。不支持示例为 {"v":1,"kind":"unsupported","reason":"automatic"}。reason 取 automatic、topology、listener、exceptions、read 中之一。不要返回私密字段、用户名、认证信息、PAC 地址或错误堆栈。
- Windows 适配器为 boostnet，使用 singleProxy。GNOME 固定提供 socks 布尔值，HTTP 和 HTTPS 使用同一个本机 HTTP 代理，socks 为真时 fallbackProxy 采用同端口 SOCKS5。两个平台都返回完整例外列表。即使系统已有浙大域名，也发送 active 而非旧版 ready。学校覆盖判断完全由浏览器负责。
- 接入前先比对仓库 tests/fixtures/snapshots.json 和 extension/core/rules.js，协议有冲突先协调，禁止单边更改。

## 开发步骤

1. 复用原 proxy_state.py 的 Gio 设置监听思路，读取 org.gnome.system.proxy 和 http、https、socks、ftp 子项。按 180 毫秒左右防抖，避免客户端依次写多个键时提交半套设置。
2. 仅支持 manual 下 HTTP/HTTPS 都为 127.0.0.1 且同端口 6268 或 7897。禁用认证，不接受 FTP。SOCKS 为空或同一地址同一端口。none 返回 off，自动代理、其他端口、远端、协议不一致均返回 unsupported。不要因端口常见就宣称识别了具体客户端。
3. 保留 ignore-hosts 顺序，超过 512 项、每项超过 512 字符、包含控制字符或无法等价表达时整组拒绝。关注 GNOME 的 .example.org、IPv6、CIDR 与 Edge 的匹配差异。不要偷偷删除或扩大规则。
4. 采用独立固定目录，例如 ~/.local/share/rivu-dev/，用户级注册放在 ~/.config/microsoft-edge/NativeMessagingHosts/io.github.goodday0721.rivu_dev.json。拒绝覆盖其他注册或符号链接，支持重复安装、版本更新、只卸载自己的文件。禁止写入 ZJU-Edge 目录。
5. 无须管理员权限，明确依赖 Python 3、PyGObject 及 GNOME schema。使用隔离模拟或内存 GSettings 后端做测试，安装后应可移除下载目录。不要上传个人浏览器配置、真实代理例外或校园登录信息。

## 合并验收

- 在 Ubuntu 上运行 node --test tests/*.test.mjs，并为 Python 适配器提供独立测试。覆盖 off、自动配置、异常、两端口、有无 SOCKS、半套配置、断管退出以及消息去重。
- 用单独的 Edge 用户数据目录加载 extension/，用户主动同意增强权限后核对代理规则。验证已有浙大规则时仍然能切换到家庭配置；暂停、主机退出、重启、代理关闭、无授权均能回到预期状态。
- 对照完整计划 T01–T11，提交 Ubuntu / Edge 版本、测试指令和脱敏结果，分别列出通过和未测。校外无法验证课程视频时明确注明。Windows 测试不代表 Ubuntu 实测通过。
