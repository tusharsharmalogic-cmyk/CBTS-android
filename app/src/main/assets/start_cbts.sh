#!/data/data/com.termux/files/usr/bin/bash
# CBTS server starter. Ye script APK ke andar bundled hai aur app har baar
# Termux ko `bash -c` se bhejti hai -- Termux me koi file rakhne/banane ki zarurat nahi.

APP_DIR="/sdcard/cbt"
LOG="$HOME/cbts_server.log"
PIDFILE="$HOME/.cbts_server.pid"

# Pehle se chal raha ho to kuch mat karo
if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE" 2>/dev/null)" 2>/dev/null; then
  exit 0
fi

: > "$LOG"

if ! command -v python >/dev/null 2>&1; then
  echo "[setup] python nahi mila. Termux me chalao: pkg install python" >> "$LOG"
  exit 1
fi

if [ ! -f "$APP_DIR/app.py" ]; then
  echo "[setup] $APP_DIR/app.py nahi mila. Backend folder /sdcard/cbt me rakho aur 'termux-setup-storage' chalao." >> "$LOG"
  exit 1
fi

cd "$APP_DIR" || exit 1

# Python modules missing ho to pehli baar khud install kar do
if ! python -c "import flask" >/dev/null 2>&1; then
  echo "[setup] flask install ho raha hai..." >> "$LOG"
  if [ -f requirements.txt ]; then
    pip install -r requirements.txt >> "$LOG" 2>&1
  else
    pip install flask >> "$LOG" 2>&1
  fi
fi

termux-wake-lock 2>/dev/null
nohup python app.py --no-browser --idle-shutdown 60 >> "$LOG" 2>&1 &
PID=$!
echo "$PID" > "$PIDFILE"

# Server band hote hi wake-lock chhod do
(
  while kill -0 "$PID" 2>/dev/null; do sleep 5; done
  rm -f "$PIDFILE"
  termux-wake-unlock 2>/dev/null
) >/dev/null 2>&1 &
