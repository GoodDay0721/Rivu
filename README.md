# Rivu

在 Microsoft Edge 普通窗口为本机代理配置直连例外。适用于已连接本地网络，想继续使用现有代理访问其他网站的人。Rivu 不提供代理服务器、VPN 或校园网访问权。

**0.5.0 · 开发预览**　[开发计划](docs/Rivu-Development-Plan.md) · [测试记录](docs/Validation.md) · [Ubuntu 试用和验证](native/linux/README.md) · [隐私说明](PRIVACY.md) · [MIT](LICENSE)

**[安装商店版 0.4.0](https://microsoftedge.microsoft.com/addons/detail/rivu/cdjchojehfchbhiehgopgcobnkpgapfp)**　通过链接安装，手动填写本机 HTTP 代理端口即可使用。下图展示开发版。0.5.0 候选版增加[可选本机组件](docs/Store-Companion.md)，尚未送审。

![Rivu 设置页，示例端口和浙大配置](docs/store/assets/01-setup.png)

## 可以做什么

| 模式 | 适用情况 | 注意事项 |
|---|---|---|
| 手动填写 | 已知 127.0.0.1 上的 HTTP 代理端口，只安装扩展 | 浏览器代理改为固定配置，原有系统例外需要自行补齐。端口变化后需更新或暂停 |
| 自动识别 | Windows 11 x64，BoostNet 单一本机 HTTP 代理，另装本机组件 | 读取端口并追加规则，保留支持的例外。自动代理、未知进程或配置不兼容时不接管。已验证真实授权与本机通信 |
| 自动识别 | Ubuntu 24.04 GNOME，另装本机组件 | 只读跟随同端口的本机 HTTP 和 HTTPS 设置，可选 SOCKS5。仅支持 6268 和 7897 |

可以新建、切换、编辑和删除配置。内置浙江大学和空白模板。支持精确域名、子域通配符、IPv4 和网段。匹配预览仅核对草稿，不发送网络请求。网段规则只针对网址中的 IP 字面量；企业策略、系统路由、强制隧道和 DNS 仍然生效。尚无 Wi-Fi 自动切换或联网诊断。

## 开发版试用

1. 请用**独立的 Edge 测试配置**。保留日常的 ZJU-Edge，不要在同一配置中同时启用两个代理扩展。
2. 克隆仓库或解压源码，在 edge://extensions/ 打开开发人员模式，选择“加载解压缩的扩展”，选中仓库中的 **extension** 目录。纯扩展无需构建和额外依赖。
3. 点击图标打开设置，初次安装默认暂停。填写端口，核对需要直连的域名并保存启用。想使用增强模式，请先阅读 [Windows 试用和回退说明](docs/Windows-Preview.md) 或 [Ubuntu 试用和回退说明](native/linux/README.md)。
4. 随时可在弹窗暂停。代理覆盖影响当前用户配置的所有普通窗口。跟随系统时流量可能直接联网，不提供断网保护。离开当前网络时请核对配置。

## 开发

扩展采用原生 JavaScript 和 Manifest V3。Node 22.15+ 用于测试，无第三方 npm 依赖。使用 Windows x64、Go 1.26+、PowerShell 7 构建可选组件。

- 通用单元测试运行 `node --test tests/*.test.mjs`。
- Windows 在仓库根目录运行 `./scripts/build-windows.ps1`，会校验依赖、运行单元测试和 go vet，并将预览 ZIP 及 SHA-256 输出到 dist。二进制未签名，源码仓库不跟踪本地构建产物。
- 隔离 Edge 测试与真实注册验证步骤见 [验证说明](docs/Validation.md)。[M0 记录](docs/M0.md) 说明启动时的旧代理残留与可选权限决策。
- [GitHub Actions](https://github.com/GoodDay0721/Rivu/actions/workflows/verify.yml) 在推送主分支及提交合并申请时验证 Windows 和 Ubuntu。成功的主分支构建保留 7 天。下载后核对内层 ZIP 和 SHA-256，再将它解压到固定目录。
- 安装 Python 3.11+ 后，在 Windows 运行 `./scripts/build-windows.ps1 -Store` 生成增强版候选 ZIP、商店组件源码和 Windows 组件。开发版组件与商店版组件分别校验扩展来源。请阅读[商店提交清单](docs/store/README.md)。

| 位置 | 职责 |
|---|---|
| extension/core | 用户配置、例外校验与合并、代理控制权、后台生命周期 |
| extension | 设置页、弹窗、授权、浏览器入口 |
| native/windows | Windows 只读状态采集、v1 消息、用户级安装与移除 |
| tests/fixtures | Windows 和 GNOME 共用的匿名消息样例 |
| native/linux | GNOME 只读状态采集、用户级安装与移除、Ubuntu 验证记录 |

Rivu 源于 [GoodDay0721/ZJU-Edge](https://github.com/GoodDay0721/ZJU-Edge/tree/7c6b45109154f76e2e544d4821a2e5f53ec02d74) 的校园网场景。两者独立安装和维护。非浙江大学、微软或代理软件厂商官方项目。
