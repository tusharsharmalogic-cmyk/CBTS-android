#!/data/data/com.termux/files/usr/bin/bash
# CBTS auto-setup + server starter.
# Ye script APK ke andar bundled hai; app ise Termux ko `bash -c` se bhejti hai.
# Termux me kuch bhi manually save/copy karne ki zarurat nahi.
#
#   $1 = APK ke local "code server" ka port   $2 = bundled code ka version
#
# Code  : APK ke andar bundled -> $HOME/cbts_app (Termux ka private folder)
# Data  : sirf personal data -> /sdcard/cbt/data (tests, attempts, templates...)

BUNDLE_PORT="${1:-8765}"
BUNDLE_VER="${2:-0}"

APP_DIR="${CBTS_APP_DIR:-$HOME/cbts_app}"
DATA_DIR="${CBTS_DATA_DIR:-/sdcard/cbt/data}"
LOG="${CBTS_LOG:-$HOME/cbts_server.log}"
PIDFILE="$HOME/.cbts_server.pid"
SETUPFILE="$HOME/.cbts_setup.pid"

# Server pehle se chal raha ho ya setup chal raha ho to kuch mat karo
for f in "$PIDFILE" "$SETUPFILE"; do
  if [ -f "$f" ] && kill -0 "$(cat "$f" 2>/dev/null)" 2>/dev/null; then
    exit 0
  fi
done
echo $$ > "$SETUPFILE"
trap 'rm -f "$SETUPFILE"' EXIT

: > "$LOG"
log() { echo "[setup] $*" >> "$LOG"; }

# ---- 1) Personal data folder (/sdcard/cbt/data) ----
if ! mkdir -p "$DATA_DIR" 2>/dev/null; then
  log "storage permission nahi mili, termux-setup-storage try kar raha hu..."
  termux-setup-storage >/dev/null 2>&1
  for _ in $(seq 1 30); do
    mkdir -p "$DATA_DIR" 2>/dev/null && break
    sleep 1
  done
fi
if [ ! -d "$DATA_DIR" ]; then
  log "$DATA_DIR nahi bana. Termux ko Storage permission do (Android Settings > Apps > Termux > Permissions > Files/Storage = Allow), phir CBTS me Retry dabao."
  exit 1
fi

# ---- 2) Python + Flask (sirf pehli baar install hota hai) ----
pick_python() { command -v python 2>/dev/null || command -v python3 2>/dev/null; }
PY="$(pick_python)"
if [ -z "$PY" ]; then
  log "python install ho raha hai (pehli baar, internet chahiye)..."
  export DEBIAN_FRONTEND=noninteractive
  pkg install -y python >> "$LOG" 2>&1 || { pkg update -y >> "$LOG" 2>&1; pkg install -y python >> "$LOG" 2>&1; }
  PY="$(pick_python)"
fi
if [ -z "$PY" ]; then
  log "python install nahi hua. Internet check karo aur Retry dabao."
  exit 1
fi
if ! "$PY" -c "import flask" >/dev/null 2>&1; then
  log "flask install ho raha hai..."
  "$PY" -m pip install flask >> "$LOG" 2>&1
  if ! "$PY" -c "import flask" >/dev/null 2>&1; then
    log "flask install nahi hua. Internet check karo aur Retry dabao."
    exit 1
  fi
fi

# ---- 3) Bundled backend code ko $APP_DIR me set karo (naya APK aaye to update) ----
CUR="$(cat "$APP_DIR/.version" 2>/dev/null)"
if [ ! -f "$APP_DIR/app.py" ] || [ "$CUR" != "$BUNDLE_VER" ]; then
  log "app code set ho raha hai (v$BUNDLE_VER)..."
  ok=0
  for _ in 1 2 3 4 5; do
    if "$PY" - "$BUNDLE_PORT" "$APP_DIR" "$BUNDLE_VER" >> "$LOG" 2>&1 <<'PYEOF'
import os, shutil, sys, urllib.request, zipfile

port, dest, ver = sys.argv[1:4]
tmp = dest + ".tmp"
zpath = dest + ".zip"
shutil.rmtree(tmp, ignore_errors=True)

with urllib.request.urlopen(f"http://127.0.0.1:{port}/backend.zip", timeout=30) as r, open(zpath, "wb") as f:
    shutil.copyfileobj(r, f)

with zipfile.ZipFile(zpath) as z:
    bad = z.testzip()
    if bad:
        raise SystemExit("corrupt zip entry: " + bad)
    root = os.path.realpath(tmp)
    for n in z.namelist():
        if not os.path.realpath(os.path.join(tmp, n)).startswith(root + os.sep):
            raise SystemExit("unsafe path in zip: " + n)
    z.extractall(tmp)

if not os.path.isfile(os.path.join(tmp, "app.py")):
    raise SystemExit("app.py zip me nahi mila")
with open(os.path.join(tmp, ".version"), "w") as f:
    f.write(ver)

shutil.rmtree(dest, ignore_errors=True)
os.rename(tmp, dest)
os.remove(zpath)
PYEOF
    then ok=1; break; fi
    sleep 1
  done
  if [ "$ok" != "1" ]; then
    if [ -f "$APP_DIR/app.py" ]; then
      log "naya code nahi utra, purana code chala raha hu."
    else
      log "app code set nahi hua. CBTS app kholke Retry dabao."
      exit 1
    fi
  fi
fi

# ---- 4) Server start ----
cd "$APP_DIR" || exit 1
termux-wake-lock 2>/dev/null
CBTS_DATA_DIR="$DATA_DIR" nohup "$PY" app.py --no-browser --idle-shutdown 60 >> "$LOG" 2>&1 &
PID=$!
echo "$PID" > "$PIDFILE"

# Server band hote hi wake-lock chhod do
(
  while kill -0 "$PID" 2>/dev/null; do sleep 5; done
  rm -f "$PIDFILE"
  termux-wake-unlock 2>/dev/null
) >/dev/null 2>&1 &
