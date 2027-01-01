# Test the verifier using a signed PowerShell binary as a fixture, never as a release input.
$ErrorActionPreference='Stop'
$check="$PSScriptRoot/../scripts/verify-windows-signature.ps1"
function Assert-RivuRejected($file,$pin,$digest,$expected) {
    try { & $check -File $file -CertificateSha256 $pin -FileSha256 $digest }
    catch {
        if ($_.Exception.Message -notlike $expected) { throw }
        return
    }
    throw "Expected failure $expected"
}
$bad='0'*64
$unsigned="$PSScriptRoot/../.local/Rivu-Store-Windows.exe"
Assert-RivuRejected $unsigned $bad (Get-FileHash $unsigned).Hash '*Authenticode*NotSigned*'
$signed="$PSHOME/pwsh.exe"
$cert=(Get-AuthenticodeSignature -LiteralPath $signed).SignerCertificate
$pin=$cert.GetCertHashString([Security.Cryptography.HashAlgorithmName]::SHA256)
$digest=(Get-FileHash $signed).Hash
Assert-RivuRejected $signed $bad $digest 'Unexpected signing certificate*'
Assert-RivuRejected $signed $pin $bad 'File digest mismatch*'
$result=& $check -File $signed -CertificateSha256 $pin -FileSha256 $digest
if ($result.SHA256 -ne $digest -or $result.CertificateSha256 -ne $pin) { throw 'Invalid result' }
Write-Host 'Windows signature checks passed'
