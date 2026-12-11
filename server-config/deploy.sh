# Generic Orbit deploy: verify -> npm test on a copy -> staging -> live (backup, rollback) -> checks.
# Files: expected.txt (old hash or NEW + path), newhash.txt (new hash + path), new/<path>. Optional: MIGRATE=1.
TITLE="$1"; HERE=$(pwd); LIVE=/root/backend; SB=/root/orbit-staging-site/backend; TS=$(date +%Y%m%d-%H%M%S)
echo "=================== $TITLE ==================="
FILES=$(awk '{print $2}' newhash.txt)
REMOVE=$( [ -f remove.txt ] && cat remove.txt )
echo "### STEP 1 — live files are the GitHub version (old) or already this update (new)"
NEWN=0; OLDN=0; BAD=0
while read h f; do a=$(sha256sum "$LIVE/$f" 2>/dev/null | cut -d' ' -f1); o=$(grep " $f\$" expected.txt | cut -d' ' -f1)
  if [ "$a" = "$h" ]; then NEWN=$((NEWN+1)); elif { [ "$o" = "NEW" ] && [ -z "$a" ]; } || [ "$a" = "$o" ]; then OLDN=$((OLDN+1)); else BAD=1; echo "  STOP: $f on the server is neither the GitHub version nor this update"; fi; done < newhash.txt
[ "$BAD" = "0" ] || { echo "ABORTED — nothing changed"; exit 1; }
echo "  old: $OLDN | already new: $NEWN"
echo "### STEP 2 — npm test on an isolated copy (schema taken from the live database)"
T=/tmp/orbit-test-$TS; rm -rf $T; mkdir -p $T/backend $T/database
tar -C $LIVE --exclude=./node_modules --exclude=./data --exclude=./uploads --exclude=./.env --exclude='./*.log' --exclude=./200 -cf - . 2>/dev/null | tar -C $T/backend -xf -
ln -s $LIVE/node_modules $T/backend/node_modules
for f in $FILES; do mkdir -p "$T/backend/$(dirname $f)"; cp "new/$f" "$T/backend/$f"; done
for f in $REMOVE; do rm -f "$T/backend/$f"; done
grep -rlI "/root/backend" $T/backend --exclude-dir=node_modules 2>/dev/null | while read f; do sed -i "s#/root/backend#$T/backend#g" "$f"; done
python3 -c "
import sqlite3;c=sqlite3.connect('file:$LIVE/data/orbit.db?mode=ro',uri=True)
r=c.execute(\"SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END,name\").fetchall()
open('$T/database/schema.sql','w').write(';\n'.join(x[0] for x in r)+';\n')"
cd $T/backend && env -i PATH="$PATH" HOME=/tmp node --test --test-concurrency=1 test/*.test.js > $T/test.log 2>&1; RC=$?; cd $HERE
grep -E "^(not )?ok|^# (pass|fail)" $T/test.log
[ "$RC" = "0" ] || { echo "ABORTED — tests failed, live site not changed"; grep -E "error:|AssertionError|actual|expected" $T/test.log | head -20; rm -rf $T; exit 1; }
rm -rf $T
echo "### STEP 3 — staging first"
if [ -d $SB ]; then
  # Same files as production (review H9): staging differs only by its .env (ALLOWED_ORIGINS, PUBLIC_BASE_URL).
  for f in $FILES; do mkdir -p "$SB/$(dirname $f)"; cp "new/$f" "$SB/$f"; done
  [ -f commit.txt ] && cp commit.txt "$SB/REVISION"
  for f in $REMOVE; do rm -f "$SB/$f"; done
  [ "$MIGRATE" = "1" ] && (cd $SB && DB_PATH=$SB/data/orbit.db node src/db/migrate.js 2>&1 | sed 's/^/  staging: /' | tail -4)
  if id orbit-staging >/dev/null 2>&1 && [ "$(stat -c %G $SB)" = "orbit-staging" ]; then for f in $FILES; do chown root:orbit-staging "$SB/$f"; chmod 640 "$SB/$f"; done; chown orbit-staging:orbit-staging $SB/data/orbit.db* 2>/dev/null; fi
  pm2 restart orbit-staging --update-env >/dev/null 2>&1; sleep 5
  echo "  staging health: $(curl -s -o /dev/null -w '%{http_code}' https://staging.orbitiraq.com/api/health)"
fi
echo "### STEP 4 — live site (backup first, automatic rollback)"
B=/root/orbit-deploy-backup-$TS; mkdir -p $B
for f in $FILES; do a=$(sha256sum "$LIVE/$f" 2>/dev/null | cut -d' ' -f1); h=$(grep " $f\$" newhash.txt | cut -d' ' -f1); [ -e "$LIVE/$f" ] && [ "$a" != "$h" ] && { mkdir -p "$B/$(dirname $f)"; cp -p "$LIVE/$f" "$B/$f"; }; done
for f in $REMOVE; do [ -e "$LIVE/$f" ] && { mkdir -p "$B/$(dirname $f)"; cp -p "$LIVE/$f" "$B/$f"; }; done
/root/orbit-backup/orbit-backup.sh db >/dev/null 2>&1 && echo "  database backed up"
rollback() { echo "  FAILED: $1 — restoring the previous files"; for f in $FILES; do if [ -e "$B/$f" ]; then cp -p "$B/$f" "$LIVE/$f"; elif ! grep -q " $f\$" <(awk '$1!="NEW"' expected.txt); then rm -f "$LIVE/$f"; fi; done; for f in $REMOVE; do [ -e "$B/$f" ] && cp -p "$B/$f" "$LIVE/$f"; done; pm2 restart orbit-backend --update-env >/dev/null 2>&1; sleep 5; echo "  restored, health $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4010/api/health)"; exit 1; }
for f in $FILES; do mkdir -p "$LIVE/$(dirname $f)"; cp "new/$f" "$LIVE/$f"; done
for f in $REMOVE; do [ -e "$LIVE/$f" ] && { rm -f "$LIVE/$f"; echo "  removed $f"; }; done
[ -f commit.txt ] && cp commit.txt "$LIVE/REVISION"
for f in $FILES; do case "$f" in *.js) node --check "$LIVE/$f" 2>/dev/null || rollback "syntax error in $f";; esac; done
if [ "$MIGRATE" = "1" ]; then
  (cd $LIVE && DB_PATH=$LIVE/data/orbit.db node src/db/migrate.js > /tmp/mig-$TS.log 2>&1) || { cat /tmp/mig-$TS.log; rollback "migration failed (database unchanged: each migration is one transaction)"; }
  sed 's/^/  live: /' /tmp/mig-$TS.log | tail -5
  (cd $LIVE && DB_PATH=$LIVE/data/orbit.db node src/db/runtime-schema-contract.js 2>&1 | tail -1 | sed 's/^/  live: /')
fi
# Code stays owned by root (the app user can only read it); only data/uploads/storage/logs belong to the app user.
if id orbit >/dev/null 2>&1 && [ "$(stat -c %G $LIVE)" = "orbit" ]; then for f in $FILES; do chown root:orbit "$LIVE/$f"; chmod 640 "$LIVE/$f"; done; chown orbit:orbit $LIVE/data/orbit.db* 2>/dev/null; fi
pm2 restart orbit-backend --update-env >/dev/null 2>&1; for i in $(seq 1 20); do sleep 1; [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4010/api/health)" = "200" ] && break; done
[ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4010/api/health)" = "200" ] || rollback "server did not come back"
echo "  live updated, health 200 | file backup: $B"
echo "### STEP 5 — live checks"
L=https://orbitiraq.com; c() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
echo "  home $(c $L/) | courses $(c $L/courses.html) | course api $(c $L/api/courses/bioinformatics-beginner) | dashboard $(c https://dashboard.orbitiraq.com/login.html)"
[ -f checks.sh ] && bash checks.sh
[ "$MIGRATE" = "1" ] && /root/orbit-backup/orbit-backup.sh full >/dev/null 2>&1 && echo "  full backup refreshed (new tables included)"
echo "### readiness"; bash /root/orbit-readiness-check.sh 2>&1 | grep -E "FAIL|WARN|PASSED|RESULT"
echo "=================== DONE ==================="
