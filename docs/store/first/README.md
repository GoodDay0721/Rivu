# Rivu 0.4.0 · 独立版首发

此版本适合已安装并启用了本机 HTTP 代理、知道端口的用户。只在当前 Edge 配置的普通窗口应用规则。启用后以固定配置替换 Edge 代理，不自动继承系统例外。需要把希望保留的原有例外自行填入。暂停后恢复原有设置。开发版仍可单独测试自动识别。

## 构建和自测

1. 在仓库根目录用 Python 3.11+ 运行 `python -B scripts/package.py --first`。得到 `dist/Rivu-Standalone-0.4.0.zip` 及 SHA-256。构建会移除显式标注的本机组件代码块，校验发布清单和可用 API。独立版不具备本机通信接口或权限。
2. 运行 `python -B tests/package_test.py`。在 Windows 运行 `node tests/edge-first.mjs`，通过两个只监听本机的测试服务检查实际路由和重启。加 `--screenshots` 可更新截图。截图中的 8080 为示例端口。
3. 运行 `python -B scripts/submission.py` 生成分开的上传包、商店素材和本地填表页。该命令只写入 dist，不连接微软。若在本地重新生成，先核对 ZIP 内的根目录清单、中文描述、文件清单及哈希。

## 创建草稿

1. 使用个人 Microsoft 账号登录 [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/public/login)。如尚未加入，在[帐户设置 → 程序（Programs）](https://partner.microsoft.com/dashboard/account/v3/settings/programs)找到 **Microsoft Edge** 并选择入门（Get started）。个人开发者可选 Individual。请本人核对实际国家或地区、账户类型、发布者显示名称、联系方式与协议。注册后地区与账户类型不可修改。出现公司租户、创建工作账号或 AI Cloud Partner Program 时，先核对入口。
2. 选择 Create new extension。**只上传 Rivu-Standalone-0.4.0.zip**。核对名称 Rivu、版本 0.4.0 和简体中文简介。不要上传开发版、增强版、整个资料目录、CI 下载的外层压缩包或可执行文件。
3. Availability 建议先选 Hidden 用于小范围验证。任何得到链接且市场适用的人都可能安装。发布人需自行核对市场范围。Properties 建议选择最接近生产效率的类别，支持页为 [GitHub Issues](https://github.com/GoodDay0721/Rivu/issues)。官网可留空。如无成人内容，保持相应选项不勾选。
4. Privacy 中单一用途和权限理由见[填报文案](fields.md)。没有远程执行代码。请按页面对数据类别的具体定义判断本地配置的处理方式。仔细阅读后由发布人亲自核实数据使用声明。隐私页为 [PRIVACY.md](https://github.com/GoodDay0721/Rivu/blob/main/PRIVACY.md)。
5. Store listings 首发只填简体中文。标志及可选宣传图取自上级 assets 中的 logo.png、tile-small.png 和 tile-large.png。截图只用本目录 screenshots 下的两张。不要混用增强版展示自动识别的图片。填写后保存草稿。
6. [英文测试说明](certification.txt)可供审核人员复现。发布人确认资料和可见性后再提交。审核通过可能自动按所选可见性上架。

## 后续增强

保留同一个商店条目。取得实际签名扩展的 32 位 ID 后，再为增强版构建仅允许该 ID 的本机组件。Partner Center 的产品编号、开发用公钥推导的 ID 和临时加载的 ID 均不能用作替代。使用高于首次发布的版本号，验证原有配置迁移和组件安装、权限拒绝及撤销、重启、卸载与回退后再更新。参见[增强版流程](../README.md)。

[微软注册指引](https://learn.microsoft.com/zh-cn/microsoft-edge/extensions/publish/create-dev-account) · [微软发布指引](https://learn.microsoft.com/zh-cn/microsoft-edge/extensions/publish/publish-extension) · [扩展开发者政策](https://learn.microsoft.com/zh-cn/legal/microsoft-edge/extensions/developer-policies)
