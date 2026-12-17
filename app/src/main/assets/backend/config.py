"""Saari paths aur constants yahin. Baaki modules yahin se import karenge."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

# Personal data (tests, attempts, templates, settings, testmaker...) ka folder.
# Android app (CBTS) code ko apne andar bundle rakhta hai aur data ke liye
# CBTS_DATA_DIR=/sdcard/cbt/data set karta hai. Env set na ho to purani tarah
# repo ke andar ka ./data use hota hai (python app.py wala normal flow same rehta hai).
DATA_DIR = Path(os.environ.get("CBTS_DATA_DIR") or (BASE_DIR / "data")).expanduser()
TEMPLATES_DIR = DATA_DIR / "templates"   # exam patterns (step 2)
TESTS_DIR = DATA_DIR / "tests"           # ek test = ek .json file
ATTEMPTS_DIR = DATA_DIR / "attempts"     # ek attempt = ek .json file (step 5)
SETTINGS_FILE = DATA_DIR / "settings.json"
TESTMAKER_FILE = DATA_DIR / "testmaker.json"   # Test Maker (prompt builder) ka data
# AI prompts: key -> (default file in repo, user ka edited copy in data/)
PROMPTS = {
    "photos": (BASE_DIR / "AI_PROMPT.md", DATA_DIR / "AI_PROMPT.md"),
    "generate": (BASE_DIR / "AI_PROMPT_GENERATE.md", DATA_DIR / "AI_PROMPT_GENERATE.md"),
}

# Default sirf phone ke liye (localhost). LAN pe kholna ho: python app.py --host 0.0.0.0
HOST = "127.0.0.1"
PORT = 8080


def ensure_dirs():
    for d in (DATA_DIR, TEMPLATES_DIR, TESTS_DIR, ATTEMPTS_DIR):
        d.mkdir(parents=True, exist_ok=True)
