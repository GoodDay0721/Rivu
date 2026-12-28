# Build from repository root with PowerShell 7, Node 22.15+ and Go 1.26+.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
if (-not $IsWindows -or [Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') {
    throw 'Build on Windows x64.'
}
function Confirm-RivuExit {
    if ($LASTEXITCODE -ne 0) { throw "Previous tool exited with $LASTEXITCODE" }
}
$manifest=Get-Content extension/manifest.json -Raw | ConvertFrom-Json
if ($manifest.optional_permissions -notcontains 'nativeMessaging' -or $manifest.permissions -contains 'nativeMessaging') {
    throw 'Refusing to package a test manifest'
}
$version=$manifest.version
$dist=New-Item -ItemType Directory -Path "$root\dist" -Force
New-Item -ItemType Directory -Path "$root\.local" -Force | Out-Null
$stage=New-Item -ItemType Directory -Path "$root\.local\package-$([Guid]::NewGuid().ToString('N'))"
$ext=New-Item -ItemType Directory -Path (Join-Path $stage.FullName 'extension')
$licenses=New-Item -ItemType Directory -Path (Join-Path $stage.FullName 'licenses')
$assets=@(
    'manifest.json','popup.html','popup.js','settings.html','settings.js','style.css','ui.js','worker.js',
    'core/controller.js','core/rules.js','core/settings.js','core/status.js',
    'icons/16.png','icons/32.png','icons/48.png','icons/128.png'
)
foreach ($file in $assets) {
    $target=Join-Path $ext.FullName $file
    New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path "$root\extension" $file) -Destination $target
}
node --test tests/*.test.mjs
Confirm-RivuExit
Push-Location native/windows
try {
    go mod verify
    Confirm-RivuExit
    go test ./...
    Confirm-RivuExit
    go vet ./...
    Confirm-RivuExit
    go build -trimpath -buildvcs=false -ldflags="-s -w -H=windowsgui" -o "$root\.local\Rivu-Windows.exe" .
    Confirm-RivuExit
    $sys=go list -m -f '{{.Dir}}' golang.org/x/sys
    Confirm-RivuExit
    $goRoot=go env GOROOT
    Confirm-RivuExit
    foreach ($file in 'LICENSE','PATENTS') {
        Copy-Item -LiteralPath (Join-Path $sys $file) -Destination (Join-Path $licenses.FullName "x-sys-$file.txt")
        Copy-Item -LiteralPath (Join-Path $goRoot $file) -Destination (Join-Path $licenses.FullName "Go-$file.txt")
    }
} finally {Pop-Location}
Copy-Item .local/Rivu-Windows.exe,LICENSE,PRIVACY.md -Destination $stage.FullName
Copy-Item docs/Windows-Preview.md -Destination (Join-Path $stage.FullName 'README.txt')
$zip=Join-Path $dist.FullName "Rivu-Windows-$version-preview.zip"
[IO.Compression.ZipFile]::CreateFromDirectory($stage.FullName, "$($stage.FullName).zip")
Copy-Item -LiteralPath "$($stage.FullName).zip" -Destination $zip -Force
$hash=(Get-FileHash -LiteralPath $zip).Hash.ToLowerInvariant()
"$hash  $(Split-Path -Leaf $zip)" | Set-Content -LiteralPath "$zip.sha256" -Encoding ascii
Write-Host $zip $hash
