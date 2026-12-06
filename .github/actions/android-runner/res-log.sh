#!/usr/bin/env bash
# Memory, swap and disk every 30 s, into the job log.
while sleep 30; do
  echo "[res] $(date +%T) mem $(free -m | awk '/Mem/{print $3"/"$2}') swap $(free -m | awk '/Swap/{print $3"/"$2}') disk $(df -h / | awk 'NR==2{print $3"/"$2}')"
done
