#!/data/data/com.termux/files/usr/bin/bash
cd /sdcard/cbt || exit 1
termux-wake-lock 2>/dev/null
nohup python app.py --no-browser --idle-shutdown 300 > /data/data/com.termux/files/home/cbts_server.log 2>&1 &
( while pgrep -f "python app.py" >/dev/null; do sleep 5; done; termux-wake-unlock ) >/dev/null 2>&1 &