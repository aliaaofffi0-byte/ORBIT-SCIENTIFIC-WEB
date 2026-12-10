#!/usr/bin/env bash

set -u

cd /root/backend || exit 1

BATCH_SIZE=250
SLEEP_SECONDS=20

LOG_DIR="/root/backend/logs"
MASTER_LOG="$LOG_DIR/crossref-full-sync.log"
LOCK_FILE="/tmp/orbit-crossref-full-sync.lock"

mkdir -p "$LOG_DIR"

exec 9>"$LOCK_FILE"

if ! flock -n 9; then
  echo "$(date '+%F %T') another Crossref sync is already running" | tee -a "$MASTER_LOG"
  exit 1
fi

echo "====================================================" | tee -a "$MASTER_LOG"
echo "$(date '+%F %T') CROSSREF FULL SYNC STARTED" | tee -a "$MASTER_LOG"
echo "BATCH_SIZE=$BATCH_SIZE" | tee -a "$MASTER_LOG"
echo "====================================================" | tee -a "$MASTER_LOG"

while true; do

  REMAINING=$(
    node - <<'NODE'
const db = require('./src/db/connection');

const r = db.prepare(`
  SELECT COUNT(*) AS n
  FROM orbit_publish_journals
  WHERE
    (
      TRIM(COALESCE(issn,'')) <> ''
      OR TRIM(COALESCE(eissn,'')) <> ''
      OR TRIM(COALESCE(scopus_issn,'')) <> ''
      OR TRIM(COALESCE(scopus_eissn,'')) <> ''
    )
    AND (
      crossref_status IS NULL
      OR TRIM(COALESCE(crossref_status,'')) = ''
      OR (
        crossref_status = 'error'
        AND COALESCE(crossref_attempts,0) < 3
      )
    )
`).get();

console.log(r.n);
NODE
  )

  echo "$(date '+%F %T') remaining=$REMAINING" | tee -a "$MASTER_LOG"

  if [ "$REMAINING" -le 0 ]; then
    echo "$(date '+%F %T') CROSSREF FULL SYNC COMPLETE" | tee -a "$MASTER_LOG"
    break
  fi

  CURRENT_BATCH="$BATCH_SIZE"

  if [ "$REMAINING" -lt "$BATCH_SIZE" ]; then
    CURRENT_BATCH="$REMAINING"
  fi

  echo "$(date '+%F %T') starting batch=$CURRENT_BATCH" | tee -a "$MASTER_LOG"

  node /root/backend/scripts/orbit_publish_enrich_crossref_v2.js "$CURRENT_BATCH" \
    2>&1 | tee -a "$MASTER_LOG"

  EXIT_CODE=${PIPESTATUS[0]}

  if [ "$EXIT_CODE" -ne 0 ]; then
    echo "$(date '+%F %T') batch failed exit=$EXIT_CODE — stopping safely" | tee -a "$MASTER_LOG"
    exit "$EXIT_CODE"
  fi

  echo "$(date '+%F %T') batch complete — sleeping ${SLEEP_SECONDS}s" | tee -a "$MASTER_LOG"
  sleep "$SLEEP_SECONDS"

done
