# Rivu 商店版的可选本机组件

[商店版 0.4.0](https://microsoftedge.microsoft.com/addons/detail/rivu/cdjchojehfchbhiehgopgcobnkpgapfp) 只需手动填写端口，无需安装组件。0.5.0 为测试候选，Windows 组件尚未签名或正式发布。请勿绕过系统防护。开发版安装包无法连接商店版。

测试人员请先阅读 [Windows 组件的来源和签名](Windows-Trust.md)。

## 从手动模式切换

1. 在设置页选择自动识别，点击“授权并预览现有例外”。仅预览不会改动当前代理。拒绝授权仍可使用手动模式。
2. 核对本机端口和直连例外后保存启用。从已启用的手动模式切换时，如组件未连接、超时或代理不受支持，会保留手动配置。切换成功后如代理失效，可能恢复跟随系统。
3. 需要停止时点击暂停。选择“撤销授权”会暂停正在使用的自动模式并移除本机通信权限。重新选择手动填写，核对原有端口后保存启用。卸载组件需单独操作。

## 兼容范围

手动模式需要本机 HTTP 代理端口，无需本机组件。自动模式在 Windows 11 x64 识别由 BoostNetCore.exe 监听的单一 IPv4 回环代理；Ubuntu 商店版尚待验证，开发版在 Ubuntu 24.04 GNOME 支持 6268 和 7897 上的同端口手动代理。启用前请在设置页核对实际例外。切换网络后请再次核对。

## 配套包发布后

- Windows 用户核对来源后，双击与商店 ID 匹配的组件安装器，确认安装到当前用户的 Rivu-Store 目录。移除时先暂停扩展，再次运行原安装器，选“否”后确认卸载。
- Ubuntu 用户安装发行包所列依赖，在商店组件目录中以普通用户运行 /usr/bin/python3 -I install.py。卸载时先暂停，执行 /usr/bin/python3 -I ~/.local/share/rivu-store/install.py --remove。
- 本机主机名为 io.github.goodday0721.rivu，只允许商店扩展 cdjchojehfchbhiehgopgcobnkpgapfp。缺少组件、权限或支持的代理时可以选回手动模式。遇到无法识别的组件时不要关闭系统防护。

本页面将随匹配版本更新。需要开发版试用方法请查看[仓库说明](../README.md)。
