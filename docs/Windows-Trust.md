# Windows 组件的来源和签名

当前阶段为未签名测试。商店 0.4.0 不需要本机组件。请勿关闭 SmartScreen、导入自签根证书或使用第三方转载包。Edge 扩展的签名不能用于独立的 Windows 程序。

## 核验测试包

仅从 [Rivu 主分支检查](https://github.com/GoodDay0721/Rivu/actions/workflows/verify.yml) 中选择三个任务全部成功的推送。记录完整的 40 位提交号，下载 windows-catalog-unsigned 并解开 GitHub 的外层归档。构建保留 7 天。请使用新版 GitHub CLI 在 PowerShell 中核对来源，遇到任何错误请停止。

```powershell
$commit=Read-Host '输入已核对的 GitHub 完整提交号'
if ($commit -notmatch '^[0-9a-fA-F]{40}$') { throw '提交号无效' }
$zip='Rivu-Companion-Windows-x64-0.5.0.zip'
function Confirm-RivuOrigin([string]$file) {
    gh attestation verify $file --repo GoodDay0721/Rivu --source-ref refs/heads/main --source-digest $commit --signer-workflow GoodDay0721/Rivu/.github/workflows/verify.yml --deny-self-hosted-runners
    if ($LASTEXITCODE -ne 0) { throw '来源验证失败' }
}
Confirm-RivuOrigin $zip
$dir=New-Item -ItemType Directory -Path ('Rivu-check-'+[guid]::NewGuid())
Expand-Archive -LiteralPath $zip -DestinationPath $dir.FullName -ErrorAction Stop
Confirm-RivuOrigin (Join-Path $dir.FullName 'Rivu-Store-Windows.exe')
```

[GitHub 来源证明](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations)将文件摘要与仓库、构建流程和提交关联。仅覆盖上述工作流产生的文件。本地编译的副本可能有不同的摘要。核验成功仍需审查源代码，Windows 仍可能提示未知发布者。

## 正式签名和分发准备

1. 维护者核对发布版本、变更和依赖。签名申请需由维护者授权。拟申请 [SignPath Foundation](https://signpath.org/terms)，当前未获批准。核对已有发行形式、开源许可、团队多因素认证、审核和批准职责、隐私政策与公开的签名政策。获批后按实际协议注明证书持有人和服务提供方。
2. 签名服务应直接核验构建来源。人工批准指定提交的签名请求，使用带时间戳的 Windows Authenticode。不得把私钥、令牌或证书密码提交到 Git。记录服务返回的已签名 EXE 摘要和经独立核对的签名证书 SHA-256 指纹。
3. 在 Windows PowerShell 7 中运行 `./scripts/verify-windows-signature.ps1 -File ./Rivu-Store-Windows.exe -FileSha256 $signedHash -CertificateSha256 $certHash`。两个值分别取自已审核的签名输出记录和可信证书记录，勿从待验证的软件自行生成信任依据。验证依赖本机 Windows 信任设置。证书轮换需重新审核。
4. 仅将验证通过的已签名文件连同许可、隐私说明和使用文档打包，重新计算最终 ZIP 的 SHA-256，给最终文件单独生成来源证明并复测安装、通信和卸载。签名会改变文件摘要。当前候选包证明不覆盖未来的已签名文件。
5. 维护者确认后从本仓库 Releases 按版本发布，写明发布者、证书指纹、最终摘要、提交号和回退步骤。更新组件指南中的链接。当前工作流无发布权限，不自动上传至商店。
