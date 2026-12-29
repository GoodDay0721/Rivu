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

class Packaging(unittest.TestCase):
    def test_store_boundary(self):
        m, files = pkg.source()
        candidate = pkg.store_files(m, files)
        catalog = json.loads(candidate['manifest.json'])
        self.assertNotIn('key', catalog)
        self.assertNotIn('version_name', catalog)
        self.assertEqual(set(candidate),set(pkg.ASSETS))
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
        for bad in ('',pkg.DEV_ID,'a'*31,'z'*32,'*','../'+'a'*32):
            with self.assertRaises(ValueError):
                pkg.store_sources(bad)
        # A local fixture only. Never sign or distribute a host with this ID.
        test_id = 'abcdefghijklmnop'*2
        files=pkg.store_sources(test_id)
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

    def test_consistent_identity(self):
        import base64,hashlib
        manifest,_=pkg.source()
        prefix=hashlib.sha256(base64.b64decode(manifest['key'])).hexdigest()[:32]
        self.assertEqual(''.join(chr(97+int(v,16)) for v in prefix),pkg.DEV_ID)
        for file in ('native/linux/host.py','native/linux/install.py','native/windows/protocol.go'):
            self.assertIn(pkg.DEV_ID,(ROOT/file).read_text(encoding='utf8'))

if __name__=='__main__':
    unittest.main()
