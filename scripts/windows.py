"""Preserve Electron's resources, including all locale packs and license notices."""
import json, os, sys, shutil, zipfile
from pathlib import Path
from distribution import runtime_docs
version = json.loads(Path('package.json').read_text())['version']
from zipfile import ZipFile, ZIP_DEFLATED
dest = Path('dist/Electronic-Workbench-Windows-x64.zip')
root = 'Electronic Workbench/'
base = root + 'resources/app/'
with ZipFile(sys.argv[1]) as runtime, ZipFile(dest, 'w', ZIP_DEFLATED, compresslevel=5) as out:
    for item in runtime.infolist():
        name = item.filename
        if item.is_dir() or name == 'resources/default_app.asar':
            continue
        if name == 'electron.exe':
            name = 'Electronic Workbench.exe'
        with runtime.open(item) as source, out.open(root+name, 'w') as target:
            shutil.copyfileobj(source, target, 1024*1024)
    out.writestr(base+'package.json', json.dumps(dict(name='electronic-workbench',
        productName='Electronic Workbench',version=version,
        main='desktop/main.cjs')))
    for asset in ['desktop/main.cjs','desktop/preload.cjs','desktop/region.cjs','desktop/access.json','desktop/ru-ranges.json','dist/index.html']:
        out.write(asset, base+asset)
    out.write('dist/NOTICES.txt',root+'THIRD-PARTY-NOTICES.txt')
    for file in Path('examples').glob('*'):
        if file.is_file():
            out.write(file, root+'examples/'+file.name)
    for file in sorted(runtime_docs(version)):
        out.write(file, root+file.as_posix())
with ZipFile(dest) as z:
    assert z.testzip() is None
    assert z.read(root+'Electronic Workbench.exe')[:2]==b'MZ'
    assert z.read(base+'dist/index.html')==Path('dist/index.html').read_bytes()
    assert base+json.loads(z.read(base+'package.json'))['main'] in z.namelist()
    print(dest, dest.stat().st_size, 'bytes. Verified ZIP integrity, launcher and application files.')
