#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -eu
cd "$(dirname "$0")"
PYTHONPATH="$PWD/lib" .venv/bin/python -B engine/test_engine.py
node --check ui/app.js
node --check ui/demo.js
node test_model.cjs
if [ -d build/APPseat.app ]; then
  codesign --verify --deep --strict build/APPseat.app
  .venv/bin/python - <<'PYTHON'
import json
import marshal
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from PyInstaller.archive.readers import CArchiveReader

app = Path("build/APPseat.app")
engine = app / "Contents/Resources/engine/engine"
executables = (app / "Contents/MacOS/APPseat", engine)
for path in (app, *app.rglob("*")):
    mode = path.stat().st_mode
    required = 0o755 if path.is_dir() or path in executables else 0o644
    if mode & required != required or mode & 0o022:
        raise SystemExit(f"Unexpected permissions on {path}: {oct(mode)}")
with TemporaryDirectory() as cache:
    output = subprocess.check_output([engine, cache], input=b'{"action":"load"}')
    assert json.loads(output) == {"snapshot": None}
binary = CArchiveReader(str(engine))
modules = binary.open_embedded_archive(next(k for k in binary.toc if k.endswith(".pyz")))
private = bytes(Path.home()) + b"/"
for name in modules.toc:
    if private in marshal.dumps(modules.extract(name)):
        raise SystemExit(f"Build contains a local home path in {name}")
PYTHON
fi
