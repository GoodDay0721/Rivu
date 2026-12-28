# Rivu · Ubuntu 24.04 GNOME 开发预览

适用于 Microsoft Edge Stable 的普通窗口。只用手动模式时只需扩展。自动识别另需系统 Python 3、PyGObject 和 GNOME 设置架构（Ubuntu 软件包 python3、python3-gi、gsettings-desktop-schemas）。在日常配置之外新建 Edge 测试配置，避免与其他控制代理的扩展同时启用。不要卸载旧的 ZJU-Edge。

## 安装和回退

1. 将仓库或扩展包的 extension 目录放到长期保留的本地目录。在 edge://extensions/ 开启开发人员模式，加载解压缩的扩展，选择直接含 manifest.json 的 extension 目录。沿用 0.3.0 的公钥和清单，版本名称仍含 Windows preview。开发 ID 应为 bjnpegckepbnjppipgalmghbopibmoje。
2. 如需自动识别，在本文件所在目录打开终端，普通用户运行 `/usr/bin/python3 -I install.py`。安装完成后可删除本机组件下载目录。请保留 Edge 加载的 extension 目录。更新时先暂停、关闭 Edge，再从新版目录重复安装。
3. 扩展初始暂停。在设置页选自动识别，仅在愿意授权本机通信时继续。预览端口和原有例外，核对配置后启用。若未授权仍可手动设置端口，手动模式不会复制系统例外。
4. 要回退，先暂停，确认已跟随系统，移除测试配置里的扩展并关闭 Edge。运行 `/usr/bin/python3 -I ~/.local/share/rivu-dev/install.py --remove`。仅删除本机组件不会停用手动模式。若原文件被改动、目录或注册冲突，请保留现场并检查冲突，不要强制覆盖。

本机组件复制到 ~/.local/share/rivu-dev/，注册文件是 ~/.config/microsoft-edge/NativeMessagingHosts/io.github.goodday0721.rivu_dev.json。仅支持默认用户数据根目录，注册在该用户的 Edge Stable 配置间共享，仅允许上述开发 ID。安装程序检查符号链接和已安装文件摘要。无后台服务，无需 sudo。

## 支持范围

- 组件只读 GNOME 设置，启动时发送 v1 快照，之后合并约 180 毫秒内的变化，状态相同不重复发送。例外列表经本机管道交给扩展，不读取认证凭据、PAC 地址或访问记录。没有网络探测，不判断代理进程、节点或可用性。
- 仅接受 manual、HTTP 和 HTTPS 同为 127.0.0.1 且端口一致（6268 或 7897），不启用认证，FTP 为空。SOCKS 为空或同地址同端口，存在时按 SOCKS5 处理。空表示主机为空且端口为 0。关闭代理、PAC、配置不完整或不支持时，自动模式释放覆盖。
- 系统例外按原顺序和大小写保留，允许重复。接受普通 ASCII 主机名、*.example.org、标准 IPv4、规范 IPv4 网段（前缀 1–32）和 ::1 或 [::1]。前导点、其他 IPv6、任意通配、含端口、控制字符、超过 512 项或单项超过 512 字符等整组拒绝，不猜测等价规则。浏览器还会检查合并后上限。已有规则全部覆盖当前配置时跟随系统。
- 暂停或释放后由系统决定流量去向，可能直连。首次启动恢复期间 Edge 可能暂时沿用上次设置。不要将规则状态当作网络连通或断网保护。

## 验证

Ubuntu 24.04.4、GNOME 46、Edge Stable 150.0.4078.83、Node 24.24.0。在仓库根目录执行以下命令。Edge 测试需要 Node 22.15+、dbus-run-session、dconf、gsettings 和 /usr/bin/microsoft-edge。

```sh
node --test tests/*.test.mjs
/usr/bin/python3 -I tests/linux.py
bash tests/linux.sh
# 仅同意在一次性测试副本授予本机通信权限时执行，包含上一行
bash tests/linux.sh --enhanced
```

28 项 Node 测试、9 项 Python 测试及两组 Edge 测试通过。Python 使用内存设置。脚本另建 HOME、会话总线、dconf 和用户数据目录。增强测试将注册复制到测试用户数据根目录，仅临时副本将可选权限改为预授予。浏览器实际启动安装后的组件。未使用个人浏览数据或真实系统代理设置。

| 验收项 | 结果与边界 |
|---|---|
| T01 | 未授权初始暂停、手动代理实收请求、暂停和重启通过。未手点权限弹窗 |
| T02 | 通用规则匹配和反例测试通过 |
| T03 | 系统已有校园例外时跟随系统，切自定义追加家庭规则，切回释放，均通过 |
| T04 | 未测真实校园网与代理并行访问 |
| T05 | 未登录、播放视频或验证进度 |
| T06 | 两端口切换、关闭、恢复、组件断开重连、重启和暂停通过 |
| T07 | 异常消息、超限、版本、控制权冲突和有限重试模拟通过，未部署企业策略 |
| T08 | GNOME 两种拓扑、自动代理、认证和异常端口在隔离或内存后端通过 |
| T09 | 临时安装、重复安装、升级、冲突保护、失败回滚、移除和重装通过。未与旧扩展做真实切换 |
| T10 | 未测校外、强制隧道和 DNS 故障 |
| T11 | 消息去重、来源校验、断管和关闭 Edge 后退出通过。未做长稳、断网抓包和导出审计 |
