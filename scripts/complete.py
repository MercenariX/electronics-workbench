"""Assemble and reopen the portable, offline, source and combined distributions."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
import shutil
import struct
import subprocess
from distribution import runtime_docs

dist = Path("dist")
cache = Path(".cache")
name = "Electronic-Workbench-"
windows = dist / (name + "Windows-x64.zip")
source = dist / (name + "Source.zip")
offline = dist / (name + "Offline.zip")
combined = dist / (name + "Complete.zip")
root = "Electronic Workbench/"
app = root + "resources/app/"
version = json.loads(Path("package.json").read_text(encoding="utf8"))["version"]


def git(*args):
    return subprocess.check_output(["git", *args]).decode().strip()


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def digest(path):
    value = sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            value.update(chunk)
    return value.hexdigest()


# Use only tracked files, or the same allowlist in a distributed source tree.
allowed = ("desktop", "docs", "examples", "scripts", "src", "tests")
standalone = (".gitignore", ".prettierrc", "README.md", "package.json",
              "package-lock.json", "tsconfig.json",
              "LICENSE", "LICENSE.md", "NOTICE", "NOTICE.md")
excluded = {".git", ".cache", "node_modules", "dist", "__pycache__", "test-results"}

current_docs = runtime_docs(version)


def release_file(path):
    # Distribute current product documentation and rebuild inputs only.
    if path.parts[0] == "docs":
        return path in current_docs
    if path.suffix.lower() == ".md":
        return path.as_posix() in standalone
    return True


def valid_source(path):
    parts = path.parts
    return (bool(parts) and release_file(path)
            and (parts[0] in allowed or path.as_posix() in standalone)
            and ".." not in parts and not path.is_absolute()
            and not any(part.casefold() in excluded or part.lower().startswith(".env") for part in parts)
            and path.suffix.lower() not in {".key", ".pem", ".p12", ".pfx", ".log"}
            and path.name not in {"history.bundle", ".npmrc"}
            and path.is_file()
            and not any(parent.is_symlink() for parent in (path, *path.parents)))

if Path(".git").exists():
    check(not git("status", "--porcelain", "--untracked-files=no"),
          "Commit the revision being released first")
    files = [Path(name) for name in git("ls-files", "-z").split("\0") if name]
    files = [path for path in files if release_file(path)]
    check(all(valid_source(f) for f in files), "Review unexpected source paths")
    revision = git("rev-parse", "HEAD")
else:
    files = [Path(path) for path in standalone]
    files.extend(path for name in allowed for path in Path(name).rglob("*"))
    files = [path for path in files if valid_source(path)]
    revision = "Source snapshot (no Git history)"
check(all(Path(path) in files for path in ("package.json", "package-lock.json",
          "scripts/build.mjs", "src/index.tsx")),
      "Source snapshot lacks required rebuild inputs")
code = sorted(files)

check(current_docs.issubset(code), "Missing tracked release documentation")

def runtime_doc(path):
    return path in current_docs or (len(path.parts) == 2 and path.parts[0] == "examples")

html = (dist / "index.html").read_bytes()
start = f"""Electronic Workbench {version}  |  Windows 11 x64  |  Offline
{revision}

Extract the entire ZIP into a folder before launching.
Windows    Electronic Workbench\\Electronic Workbench.exe
Browser    index.html in Chrome or Edge
Examples   Electronic Workbench\\examples\\
Guide      Electronic Workbench\\README.md
Report     Electronic Workbench\\docs\\RELEASE-{version}.md
Source     Source\\

For signed currents and RC charging, open Analog-Validation.ewb.
Open Engineering-Tests.ewb and choose Simulate > Testbenches & sweeps.
For the computer example, open Orbita-8.ewb.
The Windows build is unsigned. Keep the adjacent runtime files together.

Українською
Розпакуйте весь ZIP в одну папку. Запустіть Electronic Workbench.exe
у папці Electronic Workbench або відкрийте index.html у Chrome чи Edge.
Щоб увімкнути українську мову, відкрийте Settings і виберіть Українська.
Схеми лежать у папці Electronic Workbench\\examples. Відкрийте Orbita-8.ewb
через меню Файл. Зберігайте власні проєкти в окремих файлах .ewb.
"""
with ZipFile(source, "w", ZIP_DEFLATED, compresslevel=6) as out:
    for path in code:
        out.write(path, "Source/" + path.as_posix())

with ZipFile(offline, "w", ZIP_DEFLATED, compresslevel=6) as out:
    out.writestr("index.html", html)
    out.write(dist / "NOTICES.txt", "THIRD-PARTY-NOTICES.txt")
    for path in code:
        if runtime_doc(path):
            out.write(path)

# Append the extras to a copy, preserving the upstream runtime's compressed bytes.
tmp = cache / "combined.tmp"
shutil.copyfile(windows, tmp)
with ZipFile(tmp, "a", ZIP_DEFLATED, compresslevel=6) as out, ZipFile(source) as src:
    out.writestr("START-HERE.txt", start.encode("utf-8-sig"))
    out.writestr("index.html", html)
    out.write(dist / "NOTICES.txt", "THIRD-PARTY-NOTICES.txt")
    for entry in src.infolist():
        out.writestr(entry.filename, src.read(entry), compress_type=entry.compress_type)

for path in (source, offline, tmp):
    with ZipFile(path) as z:
        check(z.testzip() is None, "CRC error")
        entries = z.namelist()
        check(len({k.casefold() for k in entries}) == len(entries), "Ambiguous Windows path")
        check(all(not Path(k).is_absolute() and ".." not in Path(k).parts
                  and "\\" not in k and ":" not in k for k in entries), "Unexpected path")
        if path != source:
            check(z.read("index.html") == html, "Renderer mismatch")
        if path != offline:
            for f in code:
                check(z.read("Source/" + f.as_posix()) == f.read_bytes(), str(f))
            check("Source/history.bundle" not in entries, "Unexpected Git history")
        if path == tmp:
            for f in code:
                if runtime_doc(f):
                    check(z.read(root + f.as_posix()) == f.read_bytes(), str(f))
            for item in ("main.cjs", "preload.cjs", "access.json", "region.cjs", "ru-ranges.json"):
                check(z.read(app + "desktop/" + item) == (Path("desktop") / item).read_bytes(), item)
            manifest = json.loads(z.read(app + "package.json"))
            check(manifest["version"] == version and app + manifest["main"] in entries, "Manifest")
            check(z.read(app + "dist/index.html") == html, "Packaged HTML differs")
            with z.open(root + "Electronic Workbench.exe") as f:
                head = f.read(4096)
            offset = struct.unpack_from("<I", head, 0x3C)[0]
            check(head[:2] == b"MZ" and head[offset:offset+6] == b"PE\0\0\x64\x86",
                  "Expected a PE x86-64 application")
            check(all(root + "locales/" + loc + ".pak" in entries
                      for loc in ("en-US", "uk", "ja", "fr")), "Missing locale")
            print("Verified", len(entries), "entries including Windows AMD64, code, HTML and examples")
with tmp.open("rb") as stream:
    stream.seek(-22, 2)
    signature, disk, directory_disk, on_disk, total = struct.unpack("<4sHHHH", stream.read(12))
    check(signature == b"PK\x05\x06" and not disk and not directory_disk and total == on_disk,
          "A single-volume ZIP is required")
tmp.replace(combined)
sums = [f"{digest(p)}  {p.name}" for p in (combined, dist / "index.html", source, offline, windows)]
(dist / "SHA256SUMS.txt").write_text("\n".join(sums) + "\n", encoding="utf-8")
print(combined.stat().st_size, "bytes")
print("\n".join(sums))
