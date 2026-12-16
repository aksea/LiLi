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
import marshal
from pathlib import Path
from PyInstaller.archive.readers import CArchiveReader

binary = CArchiveReader("build/APPseat.app/Contents/Resources/engine/engine")
modules = binary.open_embedded_archive(next(k for k in binary.toc if k.endswith(".pyz")))
private = bytes(Path.home()) + b"/"
for name in modules.toc:
    if private in marshal.dumps(modules.extract(name)):
        raise SystemExit(f"Build contains a local home path in {name}")
PYTHON
fi
