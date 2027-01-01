# Release check for the final, signed executable. Never runs or installs it.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$File,
    [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$CertificateSha256,
    [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$FileSha256
)
$ErrorActionPreference='Stop'
if (-not $IsWindows) { throw 'Use PowerShell 7 on Windows.' }
$exe=Get-Item -LiteralPath $File
if ($exe -isnot [IO.FileInfo] -or $exe.Extension -ne '.exe' -or $exe.LinkType) {
    throw 'Expected a regular EXE file.'
}
$stream=[IO.File]::Open($exe.FullName,'Open','Read','Read')
try {
    $hash=(Get-FileHash -InputStream $stream -Algorithm SHA256).Hash
    if ($hash -ne $FileSha256) { throw 'File digest mismatch.' }
    $sig=Get-AuthenticodeSignature -LiteralPath $exe.FullName
    if ($sig.Status -ne 'Valid' -or $sig.SignatureType -ne 'Authenticode') {
        throw "Require a valid embedded Authenticode signature. Status $($sig.Status)."
    }
    if (-not $sig.TimeStamperCertificate) { throw 'Missing timestamp.' }
    $pin=$sig.SignerCertificate.GetCertHashString([Security.Cryptography.HashAlgorithmName]::SHA256)
    if ($pin -ne $CertificateSha256) { throw 'Unexpected signing certificate.' }
    [pscustomobject]@{
        File=$exe.Name
        SHA256=$hash
        Publisher=$sig.SignerCertificate.Subject
        CertificateSha256=$pin
        TimestampAuthority=$sig.TimeStamperCertificate.Subject
    }
} finally { $stream.Dispose() }
