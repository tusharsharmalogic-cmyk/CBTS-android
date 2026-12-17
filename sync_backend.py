#!/usr/bin/env python3
"""Backend (Flask) code ko /sdcard/cbt se APK ke assets me copy karta hai.

    python sync_backend.py                # source = /sdcard/cbt
    python sync_backend.py ~/other/cbt    # koi aur folder

Sirf runtime files jaati hain (app.py, config.py, core/, static/, templates/,
requirements.txt, AI_PROMPT*.md). data/ (personal tests, attempts...), tests/,
README, githelper.py, .git, __pycache__ kabhi copy nahi hote.
Backend me kuch badalne ke baad ye chalao, commit/push karo -> GitHub Actions
naya APK bana dega aur app khulte hi Termux me naya code khud set ho jayega.
"""
import shutil
import sys
from pathlib import Path

SRC = Path(sys.argv[1] if len(sys.argv) > 1 else "/sdcard/cbt").expanduser()
DST = Path(__file__).resolve().parent / "app/src/main/assets/backend"

FILES = ["app.py", "config.py", "requirements.txt", "AI_PROMPT.md", "AI_PROMPT_GENERATE.md"]
DIRS = ["core", "static", "templates"]
IGNORE = shutil.ignore_patterns("__pycache__", "*.pyc", ".git", ".DS_Store", ".gitkeep")

if not (SRC / "app.py").is_file():
    sys.exit(f"{SRC}/app.py nahi mila - sahi backend folder do.")

if DST.exists():
    shutil.rmtree(DST)
DST.mkdir(parents=True)
for f in FILES:
    shutil.copy2(SRC / f, DST / f)
for d in DIRS:
    shutil.copytree(SRC / d, DST / d, ignore=IGNORE)

n = sum(1 for p in DST.rglob("*") if p.is_file())
print(f"OK: {n} files -> {DST}")
