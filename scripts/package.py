"""Build review-only Edge ZIP, Linux development archive, and store companion sources.

Never changes the installed host. The assigned catalog ID must be supplied separately.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / 'extension'
DIST = ROOT / 'dist'
DEV_ID = 'bjnpegckepbnjppipgalmghbopibmoje'
DEV_HOST = 'io.github.goodday0721.rivu_dev'
STORE_HOST = 'io.github.goodday0721.rivu'
ASSETS = (
    'manifest.json', 'settings.html', 'settings.js', 'popup.html', 'popup.js',
    'worker.js', 'ui.js', 'style.css', 'core/controller.js', 'core/rules.js',
    'core/settings.js', 'core/status.js', 'icons/16.png', 'icons/32.png',
    'icons/48.png', 'icons/128.png'
)


def read(base, name):
    file = base / name
    if file.is_symlink() or not file.resolve().is_relative_to(base):
        raise ValueError(f'Unexpected path {name}')
    data = file.read_bytes()
    return data if name.endswith('.png') else data.replace(b'\r\n', b'\n')


def archive(name, entries):
    DIST.mkdir(exist_ok=True)
    target = DIST / name
    with zipfile.ZipFile(target, 'w') as z:
        for path, data in sorted(entries.items()):
            info = zipfile.ZipInfo(path)
            info.create_system = 3
            info.external_attr = (0o100755 if path.endswith('/host.py') else 0o100644) << 16
            z.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(target) as z:
        if z.testzip() or set(z.namelist()) != set(entries):
            raise ValueError('Archive verification failed')
    sha = hashlib.sha256(target.read_bytes()).hexdigest()
    (DIST / (name+'.sha256')).write_text(f'{sha}  {name}\n', encoding='ascii', newline='\n')
    print(name, sha)


def source():
    assets = {name: read(EXT, name) for name in ASSETS}
    manifest = json.loads(assets['manifest.json'])
    if (manifest['manifest_version'] != 3 or manifest['permissions'] != ['proxy', 'storage']
            or manifest['optional_permissions'] != ['nativeMessaging']
            or any(k in manifest for k in ('host_permissions', 'optional_host_permissions',
                                           'content_scripts', 'externally_connectable', 'update_url'))):
        raise ValueError('Review extension permissions before packaging')
    if not re.fullmatch(r'\d+\.\d+\.\d+', manifest['version']):
        raise ValueError('Unexpected version')
    return manifest, assets


def store_files(manifest, files):
    # The store signs this package. It must not use the development public key.
    m = manifest.copy()
    del m['key'], m['version_name']
    out = files.copy()
    out['manifest.json'] = (json.dumps(m, ensure_ascii=False, indent=2)+'\n').encode()
    controller = out['core/controller.js'].decode()
    if controller.count(DEV_HOST) != 1:
        raise ValueError('Expected one development host name')
    out['core/controller.js'] = controller.replace(DEV_HOST, STORE_HOST).encode()
    guide = out['settings.js'].decode()
    lines = [line for line in guide.splitlines() if "$('guide').href" in line]
    if len(lines) != 1:
        raise ValueError('Check the companion help link')
    out['settings.js'] = guide.replace(lines[0], "  $('guide').href='https://github.com/GoodDay0721/Rivu/blob/main/docs/Store-Companion.md';").encode()
    for path, content in out.items():
        if DEV_ID.encode() in content or DEV_HOST.encode() in content:
            raise ValueError(f'Development identifier found in {path}')
    return out


def store_sources(edge_id):
    if not re.fullmatch('[a-p]{32}', edge_id) or edge_id == DEV_ID:
        raise ValueError('Supply the 32-letter Microsoft Edge Add-ons ID, not the development ID')
    scoped = {}
    for relative in ['native/linux/host.py', 'native/linux/install.py',
                     'native/windows/go.mod', 'native/windows/go.sum',
                     'tests/fixtures/snapshots.json', 'LICENSE', 'PRIVACY.md', 'docs/Store-Companion.md']:
        scoped[relative] = read(ROOT, relative)
    for file in (ROOT / 'native/windows').glob('*.go'):
        relative = file.relative_to(ROOT).as_posix()
        scoped[relative] = read(ROOT, relative)
    replacements = {
        DEV_ID: edge_id, DEV_HOST: STORE_HOST, 'Rivu-Dev': 'Rivu-Store',
        'rivu-dev': 'rivu-store', 'Rivu 开发版': 'Rivu 商店版', 'Windows 预览版': 'Windows 商店组件',
        'development host': 'store host', 'development builds': 'store builds',
        '请在独立的 Edge 测试配置中加载 extension 目录，打开设置并选择自动识别。':
            '请从 Microsoft Edge 扩展商店安装 Rivu，在设置里选择自动识别。'
    }
    for name in scoped:
        if name.endswith(('.py','.go')):
            text = scoped[name].decode()
            for old, new in replacements.items():
                text = text.replace(old, new)
            scoped[name] = text.encode()
    for name in ('native/linux/host.py','native/linux/install.py','native/windows/protocol.go'):
        if scoped[name].count(('chrome-extension://'+edge_id+'/').encode()) != 1:
            raise ValueError(f'Origin mismatch in {name}')
    for name in ('native/linux/install.py','native/windows/protocol.go'):
        if STORE_HOST.encode() not in scoped[name]:
            raise ValueError('Missing store host')
    return scoped


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--edge-id', help='Official catalog ID for companion sources only')
    args = parser.parse_args()
    m, assets = source()
    version = m['version']
    archive(f'Rivu-Edge-{version}-review.zip', store_files(m, assets))
    linux = {'extension/'+k:v for k,v in assets.items()}
    for name in ['native/linux/host.py','native/linux/install.py','native/linux/README.md','LICENSE','PRIVACY.md']:
        linux[name] = read(ROOT, name)
    archive(f'Rivu-Ubuntu-{version}-preview.zip', linux)
    if args.edge_id:
        archive(f'Rivu-Companion-{version}-source-{args.edge_id}.zip',store_sources(args.edge_id))
    else:
        print('Store companions withheld until a catalog ID is assigned.')


if __name__ == '__main__':
    main()
