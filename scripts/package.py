"""Build portable packages from the checked-out source; no secrets are collected."""
from pathlib import Path
import shutil
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
RELEASE = ROOT / 'release'
SKIP = shutil.ignore_patterns('.git', '.openai', 'node_modules', '_metadata', '__pycache__', '*.zip', '*.log', '*.dpapi', '.bridge-token', 'accounts.json', '.env', '.env.*')


def archive(folder, name):
    output = RELEASE / (name + '.zip')
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as package:
        for file in sorted(folder.rglob('*')):
            if file.is_file():
                package.write(file, file.relative_to(folder.parent))
    print(output.name)
    return output


def main():
    RELEASE.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='baiyujing-package-') as temp:
        stage = Path(temp)
        web = stage / '白玉京主页'
        extension = stage / '白玉京新标签页扩展'
        connector = stage / '白玉京AI本地连接'
        shutil.copytree(ROOT / 'web', web, ignore=SKIP)
        shutil.copytree(ROOT / 'extension', extension, ignore=SKIP)
        shutil.copytree(ROOT / 'connector', connector, ignore=SKIP)
        # Shared modules and assets follow web/, while the extension entry and
        # manifest remain extension-specific. The connector serves web/ directly.
        for file in web.iterdir():
            if file.is_dir():
                shutil.copytree(file, extension / file.name, dirs_exist_ok=True)
            elif file.name != 'index.html':
                shutil.copy2(file, extension / file.name)
        shutil.copytree(web, connector / 'www', dirs_exist_ok=True)
        local_archive = archive(connector, connector.name)
        shutil.copy2(local_archive, web / local_archive.name)
        archive(web, web.name)
        archive(extension, extension.name)


if __name__ == '__main__':
    main()
