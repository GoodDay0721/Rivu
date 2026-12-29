# Rivu 0.4.0 · Microsoft Edge Add-ons 送审准备

**首发请先看[独立版清单](first/README.md)。** 它使用独立的 ZIP、简体中文文案和两张实机截图，填写已有的本机代理端口即可使用。以下材料仅适用于包含可选本机组件的增强版。两种包只择一创建首次草稿，后续在同一商店条目上更新并提高版本号。

## 增强版

**阶段**　用于内部核验和 Partner Center 草稿。未提交，未获商店签名。开发版组件不能用于商店身份。先取得真实产品 ID 并验证两端的配套包，再决定提交审核。

## 文件与顺序

1. 在项目根目录运行 python scripts/package.py。只向 Partner Center 上传 dist/Rivu-Edge-0.4.0-review.zip。不要上传整个资料包、开发版、公钥、带 exe 的安装包或 Linux 源码。首次试发建议选 Hidden，持有链接的人可以访问，仍须审核。
2. 以 Partner Center 的实际分配结果为准核对 Edge 扩展 ID。没有 ID 时停留在草稿，不要填入开发 ID 或临时测试值。若当前流程在发布后才返回 ID，先和微软确认依赖外部组件的审核方式，不要承诺组件已可用。
3. 确认后使用 python scripts/package.py --edge-id 加上实际 32 位 ID。额外生成 Rivu-Companion-版本-source-ID.zip。仅在隔离目录解压，Windows 在 native/windows 中执行 go mod verify、go test ./... 和 go vet ./...，再用 go build -trimpath -buildvcs=false -ldflags="-s -w -H=windowsgui" -o Rivu-Windows.exe . 构建。随程序附带 MIT、Go、x/sys 许可及隐私说明。Ubuntu 在清洁测试机使用生成目录中的 native/linux/host.py 与 install.py。分发前验证安装、卸载、校验值、发布者身份和文件签名。
4. 在正式身份中验证拒绝授权、预览、启用、重启、暂停、拔除组件和撤销授权，核对 Windows 与 Ubuntu 商店版清单只允许正式来源。确保正式组件的可信下载地址已写入 docs/Store-Companion.md，完成后再交付审核。维护独立发布日志，商店扩展更新通过 Partner Center 分发。
5. 首发只使用简体中文界面，中文介绍见 listing-zh-CN.md，英文草稿供额外语言和审核参考。清单介绍为实际短描述。建议分类为生产效率，最终按后台可选类别决定。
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
