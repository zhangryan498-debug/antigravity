#!/bin/sh
# U-17 launcher parity fixtures (safe harness). Runs under bash-compatible sh
# (Git for Windows usr/bin/sh.exe is bash); macOS hardware is NOT exercised here.
# Only synthetic values and shims: no real installs, no credentials, and no
# foreign process is ever signalled. Every kill/wait/liveness operation accepts
# ONLY a positively validated, explicitly fixture-owned PID greater than 1.
set -u
# MSYS/Git-for-Windows sh started from cmd lacks coreutils on PATH.
export PATH="/usr/bin:/bin:$PATH"
if ! type -P sleep >/dev/null 2>&1; then
  sleep() { read -t "$1" -r _ < /dev/zero || true; }
fi
if ! type -P chmod >/dev/null 2>&1; then
  chmod() { :; }
fi

HERE="$(cd "$(dirname "$0")" && pwd)"
LAUNCHER="${LAUNCHER:-$HERE/../start-businesshub.command}"
SH="${SH:-${BASH:-sh}}"
REAL_NODE="$(command -v node)"
WORK="$(mktemp -d)"
REG="$WORK/owned.pids"
: > "$REG"
PASS=0
FAIL=0
IS_WIN=no
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) IS_WIN=yes ;; esac

ok()  { echo "PASS: $1"; PASS=$((PASS + 1)); }
bad() { echo "FAIL: $1"; FAIL=$((FAIL + 1)); }
check() { if [ "$1" -eq 0 ]; then ok "$2"; else bad "$2"; fi; }

# --- ownership + host-correct liveness --------------------------------------
valid_pid() { case "${1:-}" in ''|*[!0-9]*) return 1 ;; esac; [ "$1" -gt 1 ]; }
owned() { valid_pid "${1:-}" || return 1; grep -q "^$1 " "$REG" 2>/dev/null; }
own() {
  valid_pid "${1:-}" || return 1
  grep -q "^$1 " "$REG" 2>/dev/null || printf '%s %s\n' "$1" "$2" >> "$REG"
}
kind_of() { awk -v p="${1:-}" '$1==p{print $2; exit}' "$REG" 2>/dev/null; }
# native = Windows PID written by Node process.pid (MSYS kill -0 cannot see it);
# shell  = cygwin PID of a bash/sh job started by this fixture session.
alive() {
  valid_pid "${1:-}" || return 1
  owned "$1" || return 1
  if [ "$IS_WIN" = yes ] && [ "$(kind_of "$1")" = native ]; then
    tasklist //FI "PID eq $1" //NH //FO CSV 2>/dev/null | grep -q "\"node.exe\",\"$1\""
  else
    kill -0 "$1" 2>/dev/null
  fi
}
reap() {
  valid_pid "${1:-}" || return 1
  owned "$1" || return 1
  if [ "$IS_WIN" = yes ] && [ "$(kind_of "$1")" = native ]; then
    taskkill //PID "$1" //T //F >/dev/null 2>&1 || true
  else
    kill -TERM "$1" 2>/dev/null || true
    i=0
    while [ "$i" -lt 10 ] && alive "$1"; do sleep 0.2; i=$((i + 1)); done
    if alive "$1"; then kill -KILL "$1" 2>/dev/null || true; fi
  fi
  return 0
}
reap_pidfile() {
  [ -f "$1" ] || return 1
  p="$(cat "$1" 2>/dev/null || echo '')"
  valid_pid "$p" || return 1
  owned "$p" || return 1
  reap "$p"
}
cleanup_test() {
  while read -r p k; do
    valid_pid "$p" || continue
    reap "$p" || true
  done < "$REG"
  rm -rf "$WORK" 2>/dev/null || true
}
trap cleanup_test EXIT

port_free() {
  node -e "const s=require('net').createServer();s.once('error',()=>process.exit(1));s.once('listening',()=>process.exit(0));s.listen($1,'127.0.0.1')" 2>/dev/null
}

make_shims() {
  bin="$1"
  mkdir -p "$bin"
  cat > "$bin/npm" <<EOF
#!/bin/sh
echo "NPMARGV: \$*" >> "\$BH_FIX_NPMLOG"
case "\$1" in
  ci|install) exit "\${BH_FIX_NPM_EXIT:-0}" ;;
  -v|--version) echo "11.20.0"; exit 0 ;;
  run)
    case "\$2" in
      build) exit 0 ;;
      start) exec "$REAL_NODE" dist/index.js ;;
      dev) exec ./node_modules/.bin/vite --host 127.0.0.1 --port 4173 --strictPort ;;
      *) exit 0 ;;
    esac ;;
  start) exec "$REAL_NODE" dist/index.js ;;
esac
exit 0
EOF
  cat > "$bin/lsof" <<EOF
#!/bin/sh
case "\$*" in
  *tcp:4180*) cat "\$BH_FIX_PID4180" 2>/dev/null ;;
  *tcp:4173*) cat "\$BH_FIX_PID4173" 2>/dev/null ;;
esac
exit 0
EOF
  cat > "$bin/node" <<EOF
#!/bin/sh
if [ "\$1" = "-p" ] && [ "\$2" = "process.versions.node" ]; then echo "22.4.0"; exit 0; fi
if [ "\$1" = "-p" ] && [ "\$2" = "process.versions.node.split('.')[0]" ]; then echo "22" ; exit 0; fi
exec "$REAL_NODE" "\$@"
EOF
  if ! type -P sleep >/dev/null 2>&1; then
    cat > "$bin/sleep" <<'EOF'
#!/bin/sh
read -t "$1" -r _ < /dev/zero || true
EOF
  fi
  if ! type -P chmod >/dev/null 2>&1; then
    cat > "$bin/chmod" <<'EOF'
#!/bin/sh
exit 0
EOF
  fi
  chmod +x "$bin/npm" "$bin/lsof" "$bin/node" 2>/dev/null || true
  [ -f "$bin/sleep" ] && chmod +x "$bin/sleep" 2>/dev/null || true
  [ -f "$bin/chmod" ] && chmod +x "$bin/chmod" 2>/dev/null || true
}

make_fixture() {
  root="$1"; with_env="$2"
  mkdir -p "$root/app/node_modules/.bin" "$root/server/dist"
  printf '{"name":"fixture-app","version":"0.0.0","private":true}\n' > "$root/app/package.json"
  printf '{"name":"fixture-server","version":"0.0.0","private":true,"scripts":{"build":"node -e \\"\\"","start":"node dist/index.js"}}\n' > "$root/server/package.json"
  cat > "$root/server/dist/index.js" <<'EOF'
const http = require('http');
const fs = require('fs');
const { spawn } = require('child_process');
console.log('ENVLOAD=' + (process.env.BH_FIX_MARKER || 'missing'));
if (process.env.BH_FIX_SRV_PIDFILE) fs.writeFileSync(process.env.BH_FIX_SRV_PIDFILE, String(process.pid));
// A real child process: proves cleanup reaps the whole owned tree, not just parents.
const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
if (process.env.BH_FIX_CHILD_PIDFILE) fs.writeFileSync(process.env.BH_FIX_CHILD_PIDFILE, String(child.pid));
const srv = http.createServer((q, r) => r.end('ok'));
srv.listen(Number(process.env.PORT || 4180), '127.0.0.1');
// A well-behaved server forwards shutdown to its own child when signalled.
process.on('SIGTERM', () => {
  try { child.kill('SIGTERM'); } catch (e) {}
  srv.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
});
EOF
  cat > "$root/app/node_modules/.bin/vite" <<'EOF'
#!/bin/sh
exec node -e "const http=require('http');const fs=require('fs');if(process.env.BH_FIX_APP_PIDFILE)fs.writeFileSync(process.env.BH_FIX_APP_PIDFILE,String(process.pid));http.createServer((q,r)=>r.end('ok')).listen(4173,'127.0.0.1')"
EOF
  chmod +x "$root/app/node_modules/.bin/vite"
  printf 'BH_FIX_EXAMPLE=placeholder\n' > "$root/server/.env.example"
  if [ "$with_env" = yes ]; then
    printf 'BH_FIX_MARKER=loaded-ok\nBH_FIX_INJECT=$(touch %s/pwned)\n' "$root" > "$root/server/.env"
  fi
  cp "$LAUNCHER" "$root/start-businesshub.command"
  chmod +x "$root/start-businesshub.command"
}

start_sentinel() {
  port="$1"; pidfile="$2"
  BH_FIX_SENT_PF="$pidfile" node -e "const fs=require('fs');require('http').createServer((q,r)=>r.end('sentinel')).listen($port,'127.0.0.1',()=>fs.writeFileSync(process.env.BH_FIX_SENT_PF,String(process.pid)))" &
  j=$!
  own "$j" shell
  i=0
  while [ "$i" -lt 40 ]; do [ -f "$pidfile" ] && break; sleep 0.1; i=$((i + 1)); done
  if [ -f "$pidfile" ]; then own "$(cat "$pidfile")" native; fi
}

check_started() {
  root="$1"; svc="$2"
  f="$root/$svc.pid"
  res=no
  if [ -f "$f" ]; then
    p="$(cat "$f" 2>/dev/null || echo '')"
    if valid_pid "$p"; then
      own "$p" native
      if alive "$p"; then res=yes; fi
    fi
  fi
  echo "$res" > "$root/started_$svc"
}

run_launcher() {
  root="$1"; log="$2"; use_node_shim="${3:-no}"
  bin="$root/.shims"
  if [ "$use_node_shim" != "yes" ]; then
    mkdir -p "$root/.realbin"
    printf '#!/bin/sh\nexec "%s" "$@"\n' "$REAL_NODE" > "$root/.realbin/node"
    chmod +x "$root/.realbin/node"
    path="$root/.realbin:$bin:$PATH"
  else
    path="$bin:$PATH"
  fi
  (
    export PATH="$path"
    export BH_FIX_NPMLOG="$root/npm.log"
    export BH_FIX_PID4180="$root/pid4180"
    export BH_FIX_PID4173="$root/pid4173"
    export BH_FIX_SRV_PIDFILE="$root/srv.pid"
    export BH_FIX_APP_PIDFILE="$root/app.pid"
    export BH_FIX_CHILD_PIDFILE="$root/child.pid"
    export BH_FIX_NPM_EXIT="${BH_FIX_NPM_EXIT:-0}"
    "$SH" "$root/start-businesshub.command" > "$log" 2>&1 < /dev/null &
    echo $! > "$root/launcher.pid"
    wait $!
    echo $? > "$root/launcher.code"
  ) &
  runner=$!
  own "$runner" shell
  i=0
  while [ "$i" -lt 8 ]; do [ -f "$root/launcher.pid" ] && break; sleep 0.1; i=$((i + 1)); done
  if [ -f "$root/launcher.pid" ]; then own "$(cat "$root/launcher.pid")" shell; fi
  i=0
  while [ "$i" -lt 60 ]; do
    if [ -f "$root/launcher.code" ]; then break; fi
    if grep -q '已成功启动' "$log" 2>/dev/null; then break; fi
    sleep 0.25
    i=$((i + 1))
  done
  sleep 0.5
  # Proof of REAL startup while services are alive, before asking launcher to exit.
  check_started "$root" srv
  check_started "$root" app
  check_started "$root" child
  lpid="$(cat "$root/launcher.pid" 2>/dev/null || echo '')"
  if valid_pid "$lpid" && owned "$lpid"; then
    kill -TERM "$lpid" 2>/dev/null || true
  else
    echo invalid > "$root/launcher.signal"
  fi
  i=0
  while [ "$i" -lt 40 ] && alive "$runner"; do sleep 0.25; i=$((i + 1)); done
  if alive "$runner"; then
    if valid_pid "$lpid" && owned "$lpid"; then kill -KILL "$lpid" 2>/dev/null || true; fi
    i=0
    while [ "$i" -lt 20 ] && alive "$runner"; do sleep 0.25; i=$((i + 1)); done
  fi
  # Grace period: the LAUNCHER's own cleanup must stop its trees before any
  # fixture fallback reap happens.
  i=0
  left=1
  while [ "$i" -lt 16 ]; do
    left=0
    for svc in srv app child; do
      f="$root/$svc.pid"
      if [ -f "$f" ]; then
        p="$(cat "$f" 2>/dev/null || echo '')"
        if valid_pid "$p" && owned "$p" && alive "$p"; then left=1; fi
      fi
    done
    if [ "$left" -eq 0 ]; then break; fi
    sleep 0.3
    i=$((i + 1))
  done
  if [ "$left" -eq 0 ]; then echo yes > "$root/cleaned_by_launcher"; else echo no > "$root/cleaned_by_launcher"; fi
}

echo "== U-17 launcher fixtures against: $LAUNCHER"
echo "== shell: $SH win=$IS_WIN"

# --- static contracts -------------------------------------------------------
"$SH" -n "$LAUNCHER" 2>/dev/null
check $? "launcher parses under sh -n"
if grep -q 'kill $OLD' "$LAUNCHER"; then rc=1; else rc=0; fi
check $rc "launcher contains no lsof-pid kill of port occupants"
if grep -q 'BASH_SOURCE' "$LAUNCHER" && "$SH" -c 'source "$1" >/dev/null 2>&1; type find_root >/dev/null 2>&1' _ "$LAUNCHER"; then rc=0; else rc=1; fi
check $rc "launcher is sourceable for fixtures without auto-running main"
PL="$(grep -n 'require_ports_free ||' "$LAUNCHER" | head -n 1 | cut -d: -f1)"
EL="$(grep -n 'init_env_file "$ROOT_DIR"' "$LAUNCHER" | head -n 1 | cut -d: -f1)"
IL="$(grep -n 'install_deps "$ROOT_DIR" ||' "$LAUNCHER" | head -n 1 | cut -d: -f1)"
if [ -n "$PL" ] && [ -n "$EL" ] && [ -n "$IL" ] && [ "$PL" -lt "$EL" ] && [ "$PL" -lt "$IL" ]; then rc=0; else rc=1; fi
check $rc "launcher checks ports before config init AND before installing"

# --- harness discipline self-tests (no unsafe fallback anywhere) -------------
if alive "" || alive 0 || alive 999999; then rc=1; else rc=0; fi
check $rc "harness alive() rejects empty/zero/unowned PIDs"
NREG="$(wc -l < "$REG")"
if reap "" || reap 0 || reap 999999; then rc=1; else rc=0; fi
check $rc "harness reap() rejects empty/zero/unowned PIDs without signalling"
if [ "$(wc -l < "$REG")" -eq "$NREG" ]; then rc=0; else rc=1; fi
check $rc "harness registry unchanged by rejected reap attempts"

# --- scenario A: ports occupied by foreign (fixture-owned) sentinels ---------
RA="$WORK/a"
make_fixture "$RA" no
make_shims "$RA/.shims"
start_sentinel 4180 "$RA/pid4180"
start_sentinel 4173 "$RA/pid4173"
S1="$(cat "$RA/pid4180" 2>/dev/null || echo '')"
S2="$(cat "$RA/pid4173" 2>/dev/null || echo '')"
run_launcher "$RA" "$RA/run.log" no
if alive "$S1" && alive "$S2"; then rc=0; else rc=1; fi
check $rc "A: foreign port occupants survive launcher run"
if grep -q '占用' "$RA/run.log" 2>/dev/null && [ "$(cat "$RA/launcher.code" 2>/dev/null || echo 0)" -ne 0 ]; then rc=0; else rc=1; fi
check $rc "A: occupied port refuses with clear nonzero exit"
if [ -f "$RA/npm.log" ]; then rc=1; else rc=0; fi
check $rc "A: no install attempted while ports occupied"
if [ -f "$RA/server/.env" ]; then rc=1; else rc=0; fi
check $rc "A: no config initialization while ports occupied"
reap_pidfile "$RA/pid4180" || bad "A: sentinel 4180 pidfile invalid"
reap_pidfile "$RA/pid4173" || bad "A: sentinel 4173 pidfile invalid"
sleep 0.3
if port_free 4180 && port_free 4173; then rc=0; else rc=1; fi
check $rc "A: fixture reaps only its own sentinels, leaving free ports for B"

# --- scenario B: free ports, no-space path, config present -------------------
RB="$WORK/b"
make_fixture "$RB" yes
make_shims "$RB/.shims"
run_launcher "$RB" "$RB/run.log" no
if grep -q 'ci --ignore-scripts --no-audit' "$RB/npm.log" 2>/dev/null && ! grep -q '^NPMARGV: install' "$RB/npm.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "B: dependencies installed with npm ci lockfile flags (not npm install)"
for svc in srv app child; do
  if [ "$(cat "$RB/started_$svc" 2>/dev/null)" = yes ]; then rc=0; else rc=1; fi
  check $rc "B: synthetic $svc really started (pid file present, owned, alive)"
done
if grep -q 'ENVLOAD=loaded-ok' "$RB/run.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "B: server/.env loaded at runtime by node (--env-file), value visible to server"
if [ ! -f "$RB/pwned" ]; then rc=0; else rc=1; fi
check $rc "B: .env values never executed by shell (no sourcing side effect)"
if [ "$(cat "$RB/cleaned_by_launcher" 2>/dev/null)" = yes ]; then rc=0; else rc=1; fi
check $rc "B: launcher itself stopped own server/app/child trees before fixture fallback"
if port_free 4180 && port_free 4173; then rc=0; else rc=1; fi
check $rc "B: ports released after launcher shutdown"
for svc in srv app child; do reap_pidfile "$RB/$svc.pid" || true; done

# --- scenario C: space path, config present ----------------------------------
RC="$WORK/c space/fixture root"
make_fixture "$RC" yes
make_shims "$RC/.shims"
run_launcher "$RC" "$RC/run.log" no
if [ "$(cat "$RC/started_srv" 2>/dev/null)" = yes ]; then rc=0; else rc=1; fi
check $rc "C: space-path root starts server (env-file argument not split)"
if grep -q 'ENVLOAD=loaded-ok' "$RC/run.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "C: space-path .env loaded as ONE --env-file argument"
if [ "$(cat "$RC/cleaned_by_launcher" 2>/dev/null)" = yes ]; then rc=0; else rc=1; fi
check $rc "C: space-path cleanup leaves no owned process behind"
for svc in srv app child; do reap_pidfile "$RC/$svc.pid" || true; done

# --- scenario D: no-space path, no config ------------------------------------
RD="$WORK/d"
make_fixture "$RD" no
make_shims "$RD/.shims"
run_launcher "$RD" "$RD/run.log" no
if [ "$(cat "$RD/started_srv" 2>/dev/null)" = yes ]; then rc=0; else rc=1; fi
check $rc "D: plain path without .env still starts server"
if grep -q 'ENVLOAD=missing' "$RD/run.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "D: no .env means no --env-file argument and no crash"
if [ "$(cat "$RD/cleaned_by_launcher" 2>/dev/null)" = yes ]; then rc=0; else rc=1; fi
check $rc "D: plain-path no-config cleanup leaves no owned process behind"
for svc in srv app child; do reap_pidfile "$RD/$svc.pid" || true; done

# --- scenario E: space path, no config ---------------------------------------
RE="$WORK/e space/fixture root"
make_fixture "$RE" no
make_shims "$RE/.shims"
run_launcher "$RE" "$RE/run.log" no
if [ "$(cat "$RE/started_srv" 2>/dev/null)" = yes ]; then rc=0; else rc=1; fi
check $rc "E: space-path root without .env still starts server"
if grep -q 'ENVLOAD=missing' "$RE/run.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "E: space-path no .env means no --env-file argument and no crash"
for svc in srv app child; do reap_pidfile "$RE/$svc.pid" || true; done

# --- scenario F: locked-install failure propagates ---------------------------
RF="$WORK/f"
make_fixture "$RF" yes
make_shims "$RF/.shims"
BH_FIX_NPM_EXIT=7 run_launcher "$RF" "$RF/run.log" no
if [ "$(cat "$RF/launcher.code" 2>/dev/null || echo 0)" -eq 7 ]; then rc=0; else rc=1; fi
check $rc "F: npm ci exit 7 propagates as launcher exit 7"
if [ "$(cat "$RF/started_srv" 2>/dev/null)" = no ]; then rc=0; else rc=1; fi
check $rc "F: no service started after locked-install failure"
for svc in srv app child; do reap_pidfile "$RF/$svc.pid" || true; done

# --- scenario G: Node 22.4 must be rejected (>=22.5 gate) --------------------
RG="$WORK/g"
make_fixture "$RG" yes
make_shims "$RG/.shims"
run_launcher "$RG" "$RG/run.log" yes
if grep -q '22.5' "$RG/run.log" 2>/dev/null && [ "$(cat "$RG/launcher.code" 2>/dev/null || echo 0)" -ne 0 ]; then rc=0; else rc=1; fi
check $rc "G: Node 22.4 rejected with >=22.5 message and nonzero exit"
if [ -f "$RG/npm.log" ]; then rc=1; else rc=0; fi
check $rc "G: no install attempted when Node gate fails"
for svc in srv app child; do reap_pidfile "$RG/$svc.pid" || true; done

# --- scenario H: unrelated fixture sentinel survives own-tree cleanup --------
RH="$WORK/h"
make_fixture "$RH" yes
make_shims "$RH/.shims"
start_sentinel 4199 "$RH/pid4199"
S3="$(cat "$RH/pid4199" 2>/dev/null || echo '')"
run_launcher "$RH" "$RH/run.log" no
if [ "$(cat "$RH/cleaned_by_launcher" 2>/dev/null)" = yes ]; then rc=0; else rc=1; fi
check $rc "H: launcher stopped its own trees"
if alive "$S3"; then rc=0; else rc=1; fi
check $rc "H: unrelated fixture-owned sentinel on 4199 survives shutdown"
if port_free 4180 && port_free 4173; then rc=0; else rc=1; fi
check $rc "H: owned ports released while unrelated sentinel keeps listening"
reap_pidfile "$RH/pid4199" || bad "H: sentinel 4199 pidfile invalid"

# Preserve per-scenario logs for evidence when asked (never inside the repo).
if [ -n "${BH_FIX_ARTIFACTS:-}" ]; then
  mkdir -p "$BH_FIX_ARTIFACTS"
  find "$WORK" -type f \( -name 'run.log' -o -name 'npm.log' -o -name 'launcher.code' -o -name 'started_*' -o -name 'cleaned_by_launcher' -o -name 'srv.pid' -o -name 'app.pid' -o -name 'child.pid' -o -name 'owned.pids' \) | while read -r f; do
    rel="${f#"$WORK"/}"
    cp "$f" "$BH_FIX_ARTIFACTS/$(printf '%s' "$rel" | tr '/ ' '__')"
  done
fi
echo "== RESULT: pass=$PASS fail=$FAIL"
[ "$FAIL" -eq 0 ]
