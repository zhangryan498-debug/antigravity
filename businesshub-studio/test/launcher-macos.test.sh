#!/bin/sh
# U-17 launcher parity fixtures. Runs under bash-compatible sh (Git for Windows
# usr/bin/sh.exe is bash); macOS hardware is NOT exercised here. Uses only
# synthetic values and shims: no real installs, no real credentials, and no
# foreign process is ever killed by the code under test.
set -u
# MSYS/Git-for-Windows sh started from cmd lacks coreutils on PATH.
export PATH="/usr/bin:/bin:$PATH"
# Minimal Git installs may ship without sleep/chmod; fall back to builtins.
if ! type -P sleep >/dev/null 2>&1; then
  sleep() { read -t "$1" -r _ < /dev/zero || true; }
fi
if ! type -P chmod >/dev/null 2>&1; then
  chmod() { :; }
fi

HERE="$(cd "$(dirname "$0")" && pwd)"
LAUNCHER="${LAUNCHER:-$HERE/../start-businesshub.command}"
SH="${SH:-${BASH:-sh}}"
REAL_NPM="$(command -v npm)"
REAL_NODE="$(command -v node)"
WORK="$(mktemp -d)"
PASS=0
FAIL=0
SENTINELS=""

ok()  { echo "PASS: $1"; PASS=$((PASS + 1)); }
bad() { echo "FAIL: $1"; FAIL=$((FAIL + 1)); }
check() { if [ "$1" -eq 0 ]; then ok "$2"; else bad "$2"; fi; }

cleanup_test() {
  for p in $SENTINELS; do kill "$p" 2>/dev/null || true; done
  rm -rf "$WORK" 2>/dev/null || true
}
trap cleanup_test EXIT

# Reap only this fixture's own listener processes between scenarios.
reap_fixture() {
  for f in "$1/srv.pid" "$1/app.pid"; do
    if [ -f "$f" ]; then kill "$(cat "$f")" 2>/dev/null || true; fi
  done
  sleep 0.3
}

make_shims() {
  bin="$1"
  mkdir -p "$bin"
  cat > "$bin/npm" <<EOF
#!/bin/sh
echo "NPMARGV: \$*" >> "\$BH_FIX_NPMLOG"
case "\$1" in
  ci|install) exit "\${BH_FIX_NPM_EXIT:-0}" ;;
esac
exec "$REAL_NPM" "\$@"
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
if [ "\$1" = "-p" ] && [ "\$2" = "process.versions.node.split('.')[0]" ]; then echo "22"; exit 0; fi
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
  root="$1"
  mkdir -p "$root/app/node_modules/.bin" "$root/server/dist"
  printf '{"name":"fixture-app","version":"0.0.0","private":true}\n' > "$root/app/package.json"
  printf '{"name":"fixture-server","version":"0.0.0","private":true,"scripts":{"build":"node -e \\"\\"","start":"node dist/index.js"}}\n' > "$root/server/package.json"
  cat > "$root/server/dist/index.js" <<'EOF'
const http = require('http');
const fs = require('fs');
console.log('ENVLOAD=' + (process.env.BH_FIX_MARKER || 'missing'));
if (process.env.BH_FIX_SRV_PIDFILE) fs.writeFileSync(process.env.BH_FIX_SRV_PIDFILE, String(process.pid));
http.createServer((q, r) => r.end('ok')).listen(Number(process.env.PORT || 4180), '127.0.0.1');
EOF
  cat > "$root/app/node_modules/.bin/vite" <<'EOF'
#!/bin/sh
exec node -e "const http=require('http');const fs=require('fs');if(process.env.BH_FIX_APP_PIDFILE)fs.writeFileSync(process.env.BH_FIX_APP_PIDFILE,String(process.pid));http.createServer((q,r)=>r.end('ok')).listen(4173,'127.0.0.1')"
EOF
  chmod +x "$root/app/node_modules/.bin/vite"
  printf 'BH_FIX_MARKER=loaded-ok\nBH_FIX_INJECT=$(touch %s/pwned)\n' "$root" > "$root/server/.env"
  cp "$LAUNCHER" "$root/start-businesshub.command"
  chmod +x "$root/start-businesshub.command"
}

start_sentinel() {
  port="$1"; pidfile="$2"
  node -e "require('http').createServer((q,r)=>r.end('sentinel')).listen($port,'127.0.0.1')" &
  pid=$!
  SENTINELS="$SENTINELS $pid"
  echo "$pid" > "$pidfile"
  sleep 0.4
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
    export BH_FIX_NPM_EXIT="${BH_FIX_NPM_EXIT:-0}"
    "$SH" "$root/start-businesshub.command" > "$log" 2>&1 < /dev/null &
    echo $! > "$root/launcher.pid"
    wait $!
    echo $? > "$root/launcher.code"
  ) &
  runner=$!
  i=0
  while [ "$i" -lt 60 ]; do
    if [ -f "$root/launcher.code" ]; then break; fi
    if grep -q '已成功启动' "$log" 2>/dev/null; then break; fi
    sleep 0.25
    i=$((i + 1))
  done
  sleep 0.5
  lpid="$(cat "$root/launcher.pid" 2>/dev/null || echo 0)"
  kill -TERM "$lpid" 2>/dev/null || true
  wait "$runner" 2>/dev/null || true
  sleep 0.5
}

alive() { kill -0 "$1" 2>/dev/null; }

echo "== U-17 launcher fixtures against: $LAUNCHER"
echo "== shell: $SH"

# --- static contracts -------------------------------------------------------
"$SH" -n "$LAUNCHER" 2>/dev/null
check $? "launcher parses under sh -n"
if grep -q 'kill $OLD' "$LAUNCHER"; then rc=1; else rc=0; fi
check $rc "launcher contains no lsof-pid kill of port occupants"
if grep -q 'BASH_SOURCE' "$LAUNCHER" && "$SH" -c 'source "$1" >/dev/null 2>&1; type find_root >/dev/null 2>&1' _ "$LAUNCHER"; then rc=0; else rc=1; fi
check $rc "launcher is sourceable for fixtures without auto-running main"

# --- scenario A: ports occupied by foreign processes ------------------------
RA="$WORK/a"
make_fixture "$RA"
make_shims "$RA/.shims"
start_sentinel 4180 "$RA/pid4180"
start_sentinel 4173 "$RA/pid4173"
S1="$(cat "$RA/pid4180")"
S2="$(cat "$RA/pid4173")"
run_launcher "$RA" "$RA/run.log" no
if alive "$S1" && alive "$S2"; then rc=0; else rc=1; fi
check $rc "A: foreign port occupants survive launcher run"
if grep -q '占用' "$RA/run.log" && [ "$(cat "$RA/launcher.code")" -ne 0 ]; then rc=0; else rc=1; fi
check $rc "A: occupied port refuses with clear nonzero exit"
if [ -f "$RA/npm.log" ]; then rc=1; else rc=0; fi
check $rc "A: no install attempted while ports occupied"
reap_fixture "$RA"

# --- scenario B: free ports, full startup path ------------------------------
RB="$WORK/b"
make_fixture "$RB"
make_shims "$RB/.shims"
run_launcher "$RB" "$RB/run.log" no
if grep -q 'ci --ignore-scripts --no-audit' "$RB/npm.log" 2>/dev/null && ! grep -q '^NPMARGV: install' "$RB/npm.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "B: dependencies installed with npm ci lockfile flags (not npm install)"
if grep -q 'ENVLOAD=loaded-ok' "$RB/run.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "B: server/.env loaded at runtime by node (--env-file), value visible to server"
if [ ! -f "$RB/pwned" ]; then rc=0; else rc=1; fi
check $rc "B: .env values never executed by shell (no sourcing side effect)"
LEFT=0
for f in "$RB/srv.pid" "$RB/app.pid"; do
  if [ -f "$f" ] && alive "$(cat "$f")"; then LEFT=1; fi
done
check $((1 - LEFT)) "B: cleanup terminates own server/app process trees (no leftovers)"
reap_fixture "$RB"

# --- scenario C: Node 22.4 must be rejected (>=22.5 gate) --------------------
RC="$WORK/c"
make_fixture "$RC"
make_shims "$RC/.shims"
run_launcher "$RC" "$RC/run.log" yes
if grep -q '22.5' "$RC/run.log" 2>/dev/null && [ "$(cat "$RC/launcher.code")" -ne 0 ]; then rc=0; else rc=1; fi
check $rc "C: Node 22.4 rejected with >=22.5 message and nonzero exit"
reap_fixture "$RC"

# --- scenario D: locked-install failure propagates --------------------------
RD="$WORK/d"
make_fixture "$RD"
make_shims "$RD/.shims"
BH_FIX_NPM_EXIT=7 run_launcher "$RD" "$RD/run.log" no
if [ "$(cat "$RD/launcher.code")" -eq 7 ]; then rc=0; else rc=1; fi
check $rc "D: npm ci exit 7 propagates as launcher exit 7"
reap_fixture "$RD"

echo "== RESULT: pass=$PASS fail=$FAIL"
[ "$FAIL" -eq 0 ]