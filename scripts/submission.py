"""Assemble one self-contained first-submission folder. No account access or uploads."""
from hashlib import sha256
from html import escape
from pathlib import Path
import json
import re
import struct
import zipfile

import package as pkg

STORE = pkg.ROOT / 'docs/store'
FIRST = STORE / 'first'
HOME = 'https://github.com/GoodDay0721/Rivu'
SUPPORT = HOME + '/issues'
PRIVACY = HOME + '/blob/main/PRIVACY.md'
LOGIN = 'https://partner.microsoft.com/dashboard/microsoftedge/public/login'
PROGRAMS = 'https://partner.microsoft.com/dashboard/account/v3/settings/programs'
IMAGES = {
    'logo.png': ('扩展标志', 300, 300),
    'tile-small.png': ('小宣传图', 440, 280),
    'tile-large.png': ('大宣传图', 1400, 560),
    '01-setup.png': ('截图 1 · 设置直连规则', 1280, 800),
    '02-profiles.png': ('截图 2 · 切换配置', 1280, 800)
}


def fields():
    source = pkg.read(FIRST,'fields.md').decode()
    sections = re.split(r'^## (.+)$', source, flags=re.M)
    values = {key:value.strip() for key,value in zip(sections[1::2],sections[2::2])}
    if len(sections)!=11 or list(values)!=['单一用途','proxy','storage','详细介绍','搜索词']:
        raise ValueError('Review first-submission fields')
    terms = values['搜索词'].splitlines()
    if (not 250<=len(values['详细介绍'])<=10000 or len(terms)>7 or
            len(set(terms))!=len(terms) or any(not 1<=len(t)<=30 for t in terms)
            or sum(len(t.split()) for t in terms)>21):
        raise ValueError('Check listing length or search terms')
    values['审核测试说明'] = pkg.read(FIRST,'certification.txt').decode().strip()
    return values


def image_assets():
    for name,(_,width,height) in IMAGES.items():
        folder = FIRST / 'screenshots' if name[0].isdigit() else STORE / 'assets'
        data = pkg.read(folder,name)
        if data[:8]!=b'\x89PNG\r\n\x1a\n' or struct.unpack('>II',data[16:24])!=(width,height):
            raise ValueError(f'Invalid listing image {name}')
        yield 'assets/'+name, data


def field(name, value):
    return ('<section class="field"><div class="row"><h3>'+escape(name)+'</h3>'
            '<button type="button" aria-label="复制'+escape(name)+'">复制</button></div>'
            '<div class="value" tabindex="0">'+escape(value)+'</div></section>')


def guide(version, filename, digest):
    values = fields()
    images = ''.join(f'<figure><a href="assets/{name}" target="_blank" rel="noreferrer">'
                     f'<img src="assets/{name}" alt="{label}"></a>'
                     f'<figcaption>{label} · {width} × {height}<br>{name}</figcaption></figure>'
                     for name,(label,width,height) in IMAGES.items())
    template = pkg.read(pkg.ROOT/'scripts','submission.html').decode()
    slots = {
        'version':version,'name':filename,'digest':digest,'login':LOGIN,'programs':PROGRAMS,
        'privacy':field('Privacy policy URL · 隐私政策',PRIVACY),
        'support':field('Support · 支持地址',SUPPORT),
        'purpose':field('Single purpose · 单一用途',values['单一用途']),
        'proxy':field('proxy · 权限用途',values['proxy']),
        'storage':field('storage · 权限用途',values['storage']),
        'summary':escape(pkg.FIRST_DESCRIPTION),
        'description':field('Description · 详细介绍',values['详细介绍']),
        'terms':field('Search terms · 按行分别填写',values['搜索词']),
        'notes':field('Notes for certification · 审核测试说明',values['审核测试说明']),
        'images':images,
    }
    if set(re.findall(r'@@([a-z]+)@@',template))!=set(slots):
        raise ValueError('Review submission template')
    return re.sub(r'@@([a-z]+)@@',lambda m:slots[m[1]],template).encode()


def assemble():
    m, files = pkg.source()
    version = m['version']
    filename = f'Rivu-Standalone-{version}.zip'
    source = pkg.DIST/filename
    digest = sha256(source.read_bytes()).hexdigest()
    if (pkg.DIST/(filename+'.sha256')).read_text().strip() != digest+'  '+filename:
        raise ValueError('Package hash mismatch')
    expected = pkg.first_files(m,files)
    with zipfile.ZipFile(source) as z:
        if (len(z.namelist())!=len(expected) or set(z.namelist())!=set(expected)
                or any(z.read(k)!=data for k,data in expected.items())):
            raise ValueError('Standalone ZIP does not match current sources')
        if json.loads(z.read('manifest.json'))['permissions']!=['proxy','storage']:
            raise ValueError('Check standalone permissions')
    deliverables = {
        filename:source.read_bytes(),
        'index.html':guide(version,filename,digest),
        'fields.md':pkg.read(FIRST,'fields.md'),
        'certification.txt':pkg.read(FIRST,'certification.txt'),
        'PRIVACY.md':pkg.read(pkg.ROOT,'PRIVACY.md'),
        **dict(image_assets())
    }
    location = pkg.DIST/f'Rivu-Submission-{version}'
    if location.is_symlink() or not location.resolve().is_relative_to(pkg.DIST.resolve()):
        raise ValueError('Unexpected assembly directory')
    if location.exists():
        for item in location.rglob('*'):
            relative = item.relative_to(location).as_posix()
            if (item.is_symlink() or not item.resolve().is_relative_to(location.resolve())
                    or relative not in set(deliverables)|{'SHA256SUMS.txt','assets'}):
                raise ValueError('Use an empty output folder or remove unknown files first')
    sums = ''.join(f'{sha256(data).hexdigest()}  {name}\n' for name,data in sorted(deliverables.items()))
    deliverables['SHA256SUMS.txt'] = sums.encode()
    for path,data in deliverables.items():
        target=location/path
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_bytes(data)
        if target.read_bytes()!=data:
            raise ValueError(f'Verification failed for {path}')
    print('Local submission directory:',location.name)
    print('Extension ZIP:',filename,digest)
    return location


if __name__=='__main__':
    assemble()
