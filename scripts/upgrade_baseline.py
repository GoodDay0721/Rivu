"""Recreate the manual-only 0.4.0 upgrade fixture from pinned assets."""
import io
import json
import subprocess
import zipfile

import package

REV = 'ed6e3b1b6ead27881741212d21e6664152283303'
source = subprocess.check_output(['git', 'archive', '--format=zip', REV, 'extension'], cwd=package.ROOT)
with zipfile.ZipFile(io.BytesIO(source)) as tree:
    files = {name: tree.read('extension/' + name) for name in package.ASSETS}
for name, data in files.items():
    if not name.endswith('.png'):
        files[name] = data.replace(b'\r\n', b'\n')
manifest = json.loads(files['manifest.json'])
assert manifest['version'] == '0.4.0'
package.archive('Rivu-Standalone-0.4.0.zip', package.first_files(manifest, files))
