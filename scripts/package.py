"""Build Edge review ZIPs, Linux development archive, and store companion sources.

Never changes the installed host. Production companions are bound to the verified listing.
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
STORE_ID = 'cdjchojehfchbhiehgopgcobnkpgapfp'
FIRST_DESCRIPTION = '为 Microsoft Edge 普通窗口配置本机 HTTP 代理，指定校园网或局域网地址直连。支持切换配置、离线检查规则和随时暂停。'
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


def omit_companion(data, path):
    """Drop explicitly marked blocks. The development sources run without preprocessing."""
    begin, end = ('<!-- #if companion -->', '<!-- #endif -->') if path.endswith('.html') else (
        '// #if companion', '// #endif')
    out = []
    skipping = False
    for line in data.decode().splitlines(keepends=True):
        if line.strip() == begin and not skipping:
            skipping = True
        elif line.strip() == end and skipping:
            skipping = False
        elif '#if' in line or '#endif' in line:
            raise ValueError(f'Unexpected build directive in {path}')
        elif not skipping:
            out.append(line)
    if skipping:
        raise ValueError(f'Unterminated companion block in {path}')
    return ''.join(out).encode()


def first_files(manifest, files):
    """Standalone listing. No external Rivu binaries or ID-dependent native access."""
    if (manifest.get('permissions') != ['proxy','storage']
            or manifest.get('optional_permissions') != ['nativeMessaging']
            or set(files) != set(ASSETS)):
        raise ValueError('Review the standalone package inputs')
    m = {k:v for k,v in manifest.items() if k not in ('key','version_name','optional_permissions')}
    m.update(name='__MSG_extensionName__', description='__MSG_extensionDescription__', default_locale='zh_CN')
    messages = {'extensionName':{'message':manifest['name']},
                'extensionDescription':{'message':FIRST_DESCRIPTION}}
    out = {name:omit_companion(data,name) if name.endswith(('.js','.html')) else data
           for name,data in files.items()}
    for name, obj in [('manifest.json',m),('_locales/zh_CN/messages.json',messages)]:
        out[name] = (json.dumps(obj, ensure_ascii=False, indent=2)+'\n').encode()
    forbidden = (DEV_ID, STORE_HOST, 'nativeMessaging', 'connectNative', 'sendNativeMessage',
                 '.permissions.', '自动识别', '本机组件', 'BoostNet', 'Store-Companion.md',
                 'parseSnapshot', 'chrome.storage.sync', 'XMLHttpRequest', 'fetch(', 'WebSocket(')
    for path, data in out.items():
        if not path.endswith('.png') and any(word.encode() in data for word in forbidden):
            raise ValueError(f'Check standalone permissions, wording and APIs in {path}')
    return out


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
    messages = {'extensionName':{'message':m['name']},
                'extensionDescription':{'message':m['description']}}
    m.update(name='__MSG_extensionName__', description='__MSG_extensionDescription__', default_locale='zh_CN')
    out['_locales/zh_CN/messages.json'] = (json.dumps(messages, ensure_ascii=False, indent=2)+'\n').encode()
    # A reused unpacked directory can otherwise keep the previous worker and
    # its manual-only controller alive across a restart.
    worker = f"worker-{m['version']}.js"
    m['background'] = {**m['background'],'service_worker':worker}
    out[worker] = out.pop('worker.js')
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
    if edge_id != STORE_ID or not re.fullmatch('[a-p]{32}', edge_id) or edge_id == DEV_ID:
        raise ValueError('Only the assigned Rivu catalog identity is supported')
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
            if any(word in text for word in (DEV_ID,DEV_HOST,'Rivu-Dev','rivu-dev')):
                raise ValueError(f'Development identifier found in {name}')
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
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--edge-id', choices=[STORE_ID], help='Verify the assigned Rivu catalog ID')
    mode.add_argument('--store', action='store_true', help='Include companion sources for the Rivu listing')
    mode.add_argument('--first', action='store_true', help='Build only the standalone first submission')
    args = parser.parse_args()
    m, assets = source()
    version = m['version']
    if args.first:
        archive(f'Rivu-Standalone-{version}.zip', first_files(m,assets))
        return
    archive(f'Rivu-Edge-{version}-review.zip', store_files(m, assets))
    linux = {'extension/'+k:v for k,v in assets.items()}
    for name in ['native/linux/host.py','native/linux/install.py','native/linux/README.md','LICENSE','PRIVACY.md']:
        linux[name] = read(ROOT, name)
    archive(f'Rivu-Ubuntu-{version}-preview.zip', linux)
    if args.edge_id or args.store:
        archive(f'Rivu-Companion-{version}-source-{STORE_ID}.zip',store_sources(STORE_ID))
    else:
        print('Use --store to include companion sources.')


if __name__ == '__main__':
    main()
