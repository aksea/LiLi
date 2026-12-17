#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -eu
cd "$(dirname "$0")"
PYTHONPATH="$PWD/lib" .venv/bin/python -B engine/test_engine.py
node --check ui/app.js
node --check ui/demo.js
node test_model.cjs
app='build/LiLi!.app'
if [ -d "$app" ]; then
  codesign --verify --deep --strict "$app"
  .venv/bin/python - "$app" <<'PYTHON'
import json
import marshal
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from PyInstaller.archive.readers import CArchiveReader

app = Path(sys.argv[1])
engine = app / "Contents/Resources/engine/engine"
executables = (app / "Contents/MacOS/LiLi", engine)
for path in (app, *app.rglob("*")):
    mode = path.stat().st_mode
    required = 0o755 if path.is_dir() or path in executables else 0o644
    if mode & required != required or mode & 0o022:
        raise SystemExit(f"Unexpected permissions on {path}: {oct(mode)}")
# Unknown operations must be rejected before USB discovery.
with TemporaryDirectory() as root:
    output = subprocess.check_output([engine, root], input=b'{"action":"offline-probe"}', timeout=20)
    assert json.loads(output) == {"error": "未知的操作。"}
    assert {p.name for p in Path(root).iterdir()} == {".lock"}
    assert (Path(root) / ".lock").stat().st_size == 0
binary = CArchiveReader(str(engine))
modules = binary.open_embedded_archive(next(k for k in binary.toc if k.endswith(".pyz")))
private = bytes(Path.home()) + b"/"
for name in modules.toc:
    if private in marshal.dumps(modules.extract(name)):
        raise SystemExit(f"Build contains a local home path in {name}")
PYTHON
fi
