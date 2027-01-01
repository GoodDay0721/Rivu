# Rivu 0.5.0 · Microsoft Edge Add-ons 更新准备

[0.4.0 独立版](first/README.md)已通过隐藏链接发布。继续使用同一条目 cdjchojehfchbhiehgopgcobnkpgapfp，保持 Hidden。以下是增强版候选材料，尚未送审。

## 文件与顺序

1. 在 Windows x64 仓库根目录运行 `./scripts/build-windows.ps1 -Store`。只有 dist/Rivu-Edge-0.5.0-review.zip 用于扩展更新。不要上传公钥、组件、源码或开发版。独立版生成脚本仅用于回归。
2. Windows 组件位于 Rivu-Companion-Windows-x64-0.5.0.zip，目前未签名。确认分发方式、文件签名和最终校验值，提供稳定的可信下载链接，更新 [安装说明](../Store-Companion.md)。以最终分发包复测安装、授权、撤销和卸载。
3. Linux 负责人使用 Rivu-Companion-0.5.0-source-ID.zip 中的 native/linux 验证商店来源、安装和移除。在通过验证前，请勿承诺已支持 Linux 商店版自动识别。核对介绍、审核说明和截图与实际支持范围一致。
4. 核对新增的可选权限 nativeMessaging、隐私声明和审核员测试路径。使用商店实际分发的版本复查旧版配置迁移。仓库验证使用隔离环境加载解压包。
5. 继续使用简体中文界面，中文介绍见 listing-zh-CN.md，英文草稿供额外语言和审核参考。清单介绍为实际短描述。建议分类为生产效率，最终按后台可选类别决定。
6. 标志使用 assets/logo.png，300 × 300。小图和大图分别为 tile-small.png 和 tile-large.png，尺寸 440 × 280、1400 × 560。三张真实截图均为 1280 × 800，使用测试配置。可在 Windows 运行 node scripts/store-art.mjs 重新生成。

## 权限与隐私填报草稿

**单一用途**　为用户已有的本机代理设置按地址直连例外，并在当前 Edge 配置中切换、暂停和恢复这些规则。

| 字段 | 说明 |
|---|---|
| proxy | 读取 Edge 的代理控制权，在明确启用后设置普通窗口的固定代理与例外，读回核实，暂停时撤销自己的覆盖。无法在运行时再申请此权限 |
| storage | 仅在本地保存启用状态、配置名、端口、规则、所选场景与版本，避免重启丢失配置 |
| nativeMessaging | 可选。用户主动授权后与独立安装的只读主机交换本机代理状态。手动模式不依赖此权限 |
| 外部软件 | 手动模式需用户已有的 HTTP 本机代理。自动识别另需匹配的 Rivu 组件以及支持的代理配置 |
| 数据 | 本机处理用户规则、端口与系统例外，不向开发者传输。无网站读取权限、遥测、广告、远程执行代码或账户系统。请按实际版本和 Partner Center 定义逐项核对，勿误报为完全不处理任何数据 |
| 隐私网址 | https://github.com/GoodDay0721/Rivu/blob/main/PRIVACY.md |
| 支持网址 | https://github.com/GoodDay0721/Rivu/issues |

## Notes for certification

The UI is Simplified Chinese. No university login is required. Open the popup, choose 设置第一个配置, select 自定义 and enter nas.example.org and 192.168.1.0/24 on separate lines. Under 匹配预览 check nas.example.org (match) and notnas.example.org (no match). This preview does not access the network.

To test manual routing, use a disposable Edge profile and a trusted local HTTP proxy you control. Enter its loopback port under 手动填写. Select 保存并启用 and confirm that normal requests reach that proxy while explicitly listed hosts skip it. Use the popup switch to pause. Verify that original browser settings resume. No credentials or live campus service are necessary.

Automatic mode is optional. It requires the matching store companion and an explicit native messaging grant. Rejecting this permission leaves manual mode available. Provide the reviewer with tested companion downloads and version-specific setup instructions before submission. Do not direct the reviewer to sideload the development extension.

## 发布前仍由发布人完成

确认开发者身份、联系邮箱和发布协议。复核数据声明、正式 ID、配套包和下载链接，批准可见性和提交。此目录没有代替发布人的声明或签名。

[微软发布指南](https://learn.microsoft.com/en-us/microsoft-edge/extensions-chromium/publish/publish-extension) · [扩展商店政策](https://learn.microsoft.com/en-us/microsoft-edge/extensions-chromium/store-policies/developer-policies) · [本机通信](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/native-messaging)
