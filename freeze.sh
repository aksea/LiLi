#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -eu
cd "$(dirname "$0")"
: "${PYTHON:=.venv/bin/python}"
# Relocatable Python installs can embed the builder's home path in sysconfig.
mkdir -p build/public-python
"$PYTHON" - <<'PYTHON'
from pathlib import Path
import sys, sysconfig
source = Path(__import__(sysconfig._get_sysconfigdata_name()).__file__)
config = source.read_text().replace(sys.base_prefix, "/usr/local")
(Path("build/public-python") / source.name).write_text(config)
PYTHON
PYINSTALLER_CONFIG_DIR="$PWD/build/pyinstaller" PYTHONPATH="$PWD/lib" \
  "$PYTHON" -m PyInstaller -y --clean --log-level WARN --onedir \
  --paths "$PWD/build/public-python" --workpath build/work --distpath build/dist --specpath build --name engine \
  --collect-data pymobiledevice3 --copy-metadata pymobiledevice3 \
  --exclude-module pytest --exclude-module tkinter --exclude-module IPython --exclude-module PIL \
  --exclude-module pymobiledevice3.services.crash_reports --exclude-module pymobiledevice3.cli \
  engine/engine.py
