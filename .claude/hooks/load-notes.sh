#!/usr/bin/env bash
d="$CLAUDE_PROJECT_DIR"
[ -z "$d" ] && d="$PWD"
f="$d/.claude-notes/NOTES.md"
if [ -f "$f" ]; then
  echo "== PROJECT NOTES ($f) — อ่านก่อนทำต่อ; ถ้ามีข้อผิด/เก่าให้แก้ =="
  tail -n 200 "$f"
fi
exit 0
