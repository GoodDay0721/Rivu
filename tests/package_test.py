import json
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import package as pkg
import submission

class Packaging(unittest.TestCase):
    def test_first_kit_consistency(self):
        import hashlib
        m,files=pkg.source()
        name=f'Rivu-Standalone-{m["version"]}.zip'
        with tempfile.TemporaryDirectory() as path, patch.object(pkg,'DIST',Path(path)):
            pkg.archive(name,pkg.first_files(m,files))
            folder=submission.assemble()
            self.assertEqual([p.name for p in folder.rglob('*.zip')],[name])
            self.assertEqual(len(list(folder.rglob('*.png'))),5)
            guide=(folder/'index.html').read_text(encoding='utf8')
            self.assertNotIn('@@',guide)
            for item in (name,submission.PRIVACY,submission.SUPPORT,submission.PROGRAMS,
                         pkg.FIRST_DESCRIPTION,'proxy','storage','Hidden'):
                self.assertIn(item,guide)
            for line in (folder/'SHA256SUMS.txt').read_text().splitlines():
                digest,resource=line.split('  ',1)
                self.assertEqual(hashlib.sha256((folder/resource).read_bytes()).hexdigest(),digest)
            other=folder/'wrong.zip'
            other.write_bytes(b'unexpected')
            with self.assertRaises(ValueError):
                submission.assemble()
            self.assertEqual(other.read_bytes(),b'unexpected')
            pkg.archive(name,pkg.store_files(m,files))
            with self.assertRaises(ValueError):
                submission.assemble()

    def test_standalone_listing(self):
        m, original=pkg.source()
        first=pkg.first_files(m, original)
        expected=set(pkg.ASSETS)|{'_locales/zh_CN/messages.json'}
        self.assertEqual(set(first),expected)
        manifest=json.loads(first['manifest.json'])
        self.assertEqual(manifest['permissions'],['proxy','storage'])
        self.assertEqual(manifest['default_locale'],'zh_CN')
        self.assertEqual(manifest['incognito'],'not_allowed')
        for key in ['optional_permissions','host_permissions','optional_host_permissions',
                    'key','content_scripts','update_url','version_name','externally_connectable']:
            self.assertNotIn(key,manifest)
        localized=json.loads(first['_locales/zh_CN/messages.json'])
        self.assertEqual(localized[manifest['name'][6:-2]]['message'],'Rivu')
        self.assertEqual(localized[manifest['description'][6:-2]]['message'],pkg.FIRST_DESCRIPTION)
        self.assertLessEqual(len(pkg.FIRST_DESCRIPTION),132)
        self.assertIn('nativeMessaging',m['optional_permissions'])
        self.assertIn(b'connectNative',original['core/controller.js'])
        text='\n'.join(data.decode() for name,data in first.items() if not name.endswith('.png'))
        for banned in ['nativeMessaging','connectNative','sendNativeMessage','自动识别','本机组件',
                       'BoostNet','rivu_dev','io.github.goodday0721',pkg.DEV_ID,'#if companion','#endif',
                       'parseSnapshot','permissions.request','fetch(','XMLHttpRequest','<script src="http']:
            self.assertNotIn(banned,text)
        with tempfile.TemporaryDirectory() as path, patch.object(pkg,'DIST',Path(path)):
            pkg.archive('test.zip',first)
            with zipfile.ZipFile(Path(path)/'test.zip') as z:
                self.assertEqual(set(z.namelist()),expected)
                self.assertEqual(z.testzip(),None)

    def test_standalone_rejects_drift(self):
        m, files=pkg.source()
        for bad in [b'// #endif',b'// #if companion\n',b'// #if unexpected\n',
                    b'// #if companion\n// #if companion\n// #endif\n// #endif\n',
                    b'chrome.runtime.connectNative("unknown");',b'fetch("https://example.com");']:
            with self.assertRaises(ValueError):
                pkg.first_files(m,{**files,'worker.js':files['worker.js']+b'\n'+bad})
        with self.assertRaises(ValueError):
            pkg.first_files({**m,'permissions':['proxy','storage','tabs']},files)

    def test_store_boundary(self):
        m, files = pkg.source()
        candidate = pkg.store_files(m, files)
        catalog = json.loads(candidate['manifest.json'])
        self.assertNotIn('key', catalog)
        self.assertNotIn('version_name', catalog)
        worker=f"worker-{m['version']}.js"
        self.assertEqual(catalog['background']['service_worker'],worker)
        self.assertEqual(m['background']['service_worker'],'worker.js')
        self.assertEqual(set(candidate),(set(pkg.ASSETS)-{'worker.js'})|{worker,'_locales/zh_CN/messages.json'})
        self.assertEqual(catalog['default_locale'],'zh_CN')
        messages=json.loads(candidate['_locales/zh_CN/messages.json'])
        self.assertEqual(messages[catalog['name'][6:-2]]['message'],'Rivu')
        self.assertEqual(messages[catalog['description'][6:-2]]['message'],m['description'])
        self.assertEqual(catalog['optional_permissions'],['nativeMessaging'])
        self.assertIn(pkg.STORE_HOST.encode(),candidate['core/controller.js'])
        self.assertIn(pkg.DEV_HOST.encode(),files['core/controller.js'])
        self.assertTrue(all(name.endswith(('.html','.css','.js','.json','.png')) for name in candidate))
        self.assertIn('key',m)
        with tempfile.TemporaryDirectory() as path, patch.object(pkg,'DIST',Path(path)):
            pkg.archive('review.zip',candidate)
            with zipfile.ZipFile(Path(path)/'review.zip') as z:
                self.assertIn('manifest.json',z.namelist())
                self.assertEqual(z.read('manifest.json'),candidate['manifest.json'])

    def test_id_boundary(self):
        for bad in ('',pkg.DEV_ID,'a'*31,'a'*32,'z'*32,'*','../'+'a'*32):
            with self.assertRaises(ValueError):
                pkg.store_sources(bad)
        self.assertEqual(pkg.STORE_ID,'cdjchojehfchbhiehgopgcobnkpgapfp')
        files=pkg.store_sources(pkg.STORE_ID)
        self.assertIn(('chrome-extension://'+pkg.STORE_ID+'/').encode(),files['native/windows/protocol.go'])
        for path,data in files.items():
            if path.endswith(('.go','.py')):
                self.assertNotIn(pkg.DEV_ID.encode(),data)
                self.assertNotIn(pkg.DEV_HOST.encode(),data)
                self.assertNotIn(b'Rivu-Dev',data)
                self.assertNotIn(b'rivu-dev',data)
            if path.endswith('.py'):
                compile(data,path,'exec')
        self.assertIn(b'Rivu-Store',files['native/windows/install_windows.go'])
        self.assertIn(b'rivu-store',files['native/linux/install.py'])
        self.assertIn(b'--remove',files['native/linux/install.py'])

    def test_assets(self):
        images = {'logo':(300,300),'tile-small':(440,280),'tile-large':(1400,560),
                  '01-setup':(1280,800),'02-profiles':(1280,800),'03-auto':(1280,800)}
        for name,dimensions in images.items():
            data=(ROOT / 'docs/store/assets'/ (name+'.png')).read_bytes()
            self.assertEqual(data[:8],b'\x89PNG\r\n\x1a\n')
            self.assertEqual(struct.unpack('>II',data[16:24]),dimensions)
        for name in ['01-setup','02-profiles']:
            data=(ROOT/'docs/store/first/screenshots'/(name+'.png')).read_bytes()
            self.assertEqual(struct.unpack('>II',data[16:24]),(1280,800))

    def test_consistent_identity(self):
        import base64,hashlib
        manifest,_=pkg.source()
        prefix=hashlib.sha256(base64.b64decode(manifest['key'])).hexdigest()[:32]
        self.assertEqual(''.join(chr(97+int(v,16)) for v in prefix),pkg.DEV_ID)
        for file in ('native/linux/host.py','native/linux/install.py','native/windows/protocol.go'):
            self.assertIn(pkg.DEV_ID,(ROOT/file).read_text(encoding='utf8'))

if __name__=='__main__':
    unittest.main()
