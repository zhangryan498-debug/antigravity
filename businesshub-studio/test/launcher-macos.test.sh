#!/bin/sh
# U-17 launcher parity fixtures (safe harness). Runs under bash-compatible sh
# (Git for Windows usr/bin/sh.exe is bash); macOS hardware is NOT exercised here.
# Only synthetic values and shims: no real installs, no credentials, and no
# foreign process is ever signalled.
#
# Ownership model (R17-1): a PID is actionable ONLY while it is BOTH recorded as
# fixture-owned AND its LIVE identity is verified at the moment of the operation:
#   native = Windows PID from a pidfile, bound to its Win32_Process CreationDate;
#   shell  = cygwin PID of the launcher job, bound to the Windows PID discovered
#            from its unique fixture-root command line PLUS that CreationDate;
#   job    = a direct child this session spawned and still holds (wait-ed here),
#            never signalled by the harness.
# A recycled PID fails the identity comparison and is refused (zero signals).
# Known-ended ownership is retired, never signalled. reap/retire/removal errors
# propagate (R17-4); cleanup failures are combined with scenario failures.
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
BH_FIX_SCENARIOS="${BH_FIX_SCENARIOS:-${BH_FIX_ARTIFACTS:-}}"
SH="${SH:-${BASH:-sh}}"
REAL_NODE="$(command -v node)"
WORK="$(mktemp -d)"
WORK_REAL="$(cd "$WORK" && pwd -P)"
REG="$WORK/owned.pids"
: > "$REG"
PASS=0
FAIL=0
CLEANUP_RC=0
IS_WIN=no
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) IS_WIN=yes ;; esac
PS_BIN="$(printf '%s' "${SYSTEMROOT:-C:\\Windows}" | tr '\\' '/')/System32/WindowsPowerShell/v1.0/powershell.exe"
# A requested graceful shutdown traps TERM and ends in `wait`; bash reports the
# interrupted wait as 128+SIGTERM. Any other code is NOT a requested clean stop.
EXPECTED_SHUTDOWN_CODE=143
# Verify liveness/identity prerequisites BEFORE any owned process is started.
# A missing tool must fail the suite, never be read as "process ended".
if [ "$IS_WIN" = yes ]; then
  command -v tasklist >/dev/null 2>&1 || { echo "FAIL: prerequisite tasklist unavailable"; exit 1; }
  [ -x "$PS_BIN" ] || { echo "FAIL: prerequisite powershell unavailable"; exit 1; }
fi
command -v node >/dev/null 2>&1 || { echo "FAIL: prerequisite node unavailable"; exit 1; }

ok()  { echo "PASS: $1"; PASS=$((PASS + 1)); }
bad() { echo "FAIL: $1"; FAIL=$((FAIL + 1)); }
check() { if [ "$1" -eq 0 ]; then ok "$2"; else bad "$2"; fi; }

# --- host-correct live identity ---------------------------------------------
# Creation timestamp of a LIVE process, or empty when absent. Never a signal.
proc_creation() {
  valid_pid "${1:-}" || return 1
  if [ "$IS_WIN" = yes ]; then
    "$PS_BIN" -NoProfile -NonInteractive -Command \
      "(Get-CimInstance Win32_Process -Filter 'ProcessId=$1').CreationDate.ToString('o')" 2>/dev/null
  else
    ps -o lstart= -p "$1" 2>/dev/null
  fi
}
# Windows PID of the launcher shell for THIS fixture root (unique temp path), or empty.
launcher_winpid() {
  root="${1:-}"
  [ -n "$root" ] || return 1
  if [ "$IS_WIN" = yes ]; then
    "$PS_BIN" -NoProfile -NonInteractive -Command \
      "Get-CimInstance Win32_Process | Where-Object { \$_.CommandLine -like '*$root*start-businesshub.command*' } | Select-Object -First 1 -ExpandProperty ProcessId" 2>/dev/null
  else
    pgrep -f "$root.*start-businesshub.command" 2>/dev/null | head -n 1
  fi
}

valid_pid() { case "${1:-}" in ''|*[!0-9]*) return 1 ;; esac; [ "$1" -gt 1 ]; }
# Registry line: "<pid> <kind> <identity>". Ownership record alone is NOT enough.
owned() { valid_pid "${1:-}" || return 1; grep -q "^$1 " "$REG" 2>/dev/null; }
own() {
  valid_pid "${1:-}" || return 1
  grep -q "^$1 " "$REG" 2>/dev/null || printf '%s %s %s\n' "$1" "$2" "${3:-}" >> "$REG"
}
kind_of() { awk -v p="${1:-}" '$1==p{print $2; exit}' "$REG" 2>/dev/null; }
ident_of() { awk -v p="${1:-}" '$1==p{sub(/^[^ ]+ [^ ]+ /,""); print; exit}' "$REG" 2>/dev/null; }
# Retire completed ownership. Errors are NOT suppressed: a failed retire is a
# cleanup failure, never a silent success.
retire() {
  valid_pid "${1:-}" || return 1
  [ -n "${REG:-}" ] && [ -f "${REG:-}" ] || return 0
  grep -v "^$1 " "$REG" > "$REG.tmp"; grc=$?; [ "$grc" -le 1 ] || return 1
  mv "$REG.tmp" "$REG" || { rm -f "$REG.tmp" 2>/dev/null; return 1; }
  return 0
}
# Liveness only (host-correct). Used for bounded waits, never to authorise a kill.
alive() {
  valid_pid "${1:-}" || return 1
  owned "$1" || return 1
  if [ "$IS_WIN" = yes ] && [ "$(kind_of "$1")" = native ]; then
    command -v tasklist >/dev/null 2>&1 || return 2
    tl="$(tasklist //FI "PID eq $1" //NH //FO CSV 2>/dev/null)"; trc=$?
    [ "$trc" -eq 0 ] || return 2
    case "$tl" in *"\"node.exe\",\"$1\""*) return 0 ;; *) return 1 ;; esac
  else
    kill -0 "$1" 2>/dev/null
  fi
}
# Verified LIVE identity: liveness PLUS a bound identity that a recycled PID
# cannot reproduce. This is the ONLY gate authorising termination.
controlled_live() {
  valid_pid "${1:-}" || return 1
  owned "$1" || return 1
  k="$(kind_of "$1")"; id="$(ident_of "$1")"
  case "$k" in
    job)
      # Direct child held by this session (wait-ed here); never signalled.
      kill -0 "$1" 2>/dev/null ;;
    native)
      alive "$1" || return 1
      [ -n "$id" ] || return 1
      [ "$(proc_creation "$1")" = "$id" ] ;;
    shell)
      kill -0 "$1" 2>/dev/null || return 1
      [ -n "$id" ] || return 1
      if [ "$IS_WIN" = yes ]; then
        w="${id%%|*}"; rest="${id#*|}"; cr="${rest%%|*}"; lroot="${rest#*|}"
        valid_pid "$w" || return 1
        [ "$(launcher_winpid "$lroot")" = "$w" ] || return 1
        [ "$(proc_creation "$w")" = "$cr" ]
      else
        [ "$(proc_creation "$1")" = "$id" ]
      fi ;;
    *) return 1 ;;
  esac
}
# R17-1: known-ended => retire, ZERO termination calls. Alive-but-unverified =>
# refuse (return 1) without signalling or retiring. Live+verified => stop, await,
# retire; a still-live target or a failed stop/retire returns 1.
reap() {
  valid_pid "${1:-}" || return 1
  owned "$1" || return 1
  alive "$1"; arc=$?
  if [ "$arc" -eq 2 ]; then return 1; fi
  if [ "$arc" -ne 0 ]; then
    retire "$1" || return 1
    return 0
  fi
  controlled_live "$1" || return 1
  if [ "$IS_WIN" = yes ] && [ "$(kind_of "$1")" = native ]; then
    controlled_live "$1" || return 1
    taskkill //PID "$1" //T //F >/dev/null 2>&1 || return 1
  else
    kill -TERM "$1" 2>/dev/null || return 1
    i=0
    while [ "$i" -lt 10 ] && alive "$1"; do sleep 0.2; i=$((i + 1)); done
    if alive "$1"; then
      # R17-1: revalidate immediately before escalation; a recycled PID must
      # never receive KILL nor be retired as cleaned.
      controlled_live "$1" || return 1
      kill -KILL "$1" 2>/dev/null || return 1
    fi
  fi
  i=0
  while [ "$i" -lt 10 ]; do alive "$1"; a=$?; [ "$a" -eq 0 ] || break; sleep 0.2; i=$((i + 1)); done
  alive "$1"; a=$?
  if [ "$a" -ne 1 ]; then return 1; fi
  retire "$1" || return 1
  return 0
}
reap_pidfile() {
  [ -f "$1" ] || return 1
  p="$(cat "$1" 2>/dev/null || echo '')"
  valid_pid "$p" || return 1
  owned "$p" || return 1
  reap "$p"
}
# Optional pidfiles: absent = nothing to clean (not a failure); present but
# unreapable = a real cleanup failure, never blanket-ignored.
reap_optional() {
  [ -f "$1" ] || return 0
  reap_pidfile "$1" || { bad "cleanup: owned pidfile present but reap failed: $1"; return 1; }
}
# R17-4: removal is bounded to the RESOLVED fixture-owned temporary root only.
# Unowned/arbitrary paths are refused WITHOUT invoking rm (no destructive test).
remove_root() {
  root="${1:-}"
  [ -n "$root" ] || return 1
  [ -d "$root" ] || return 0
  phys="$(cd "$root" 2>/dev/null && pwd -P)" || return 1
  [ -n "${WORK_REAL:-}" ] || return 1
  case "$phys" in
    "$WORK_REAL"|"$WORK_REAL"/*) : ;;
    *) return 1 ;;
  esac
  i=0
  while [ "$i" -lt 5 ]; do
    rm -rf "$root" 2>/dev/null
    [ ! -d "$root" ] && return 0
    sleep 0.2; i=$((i + 1))
  done
  [ ! -d "$root" ] && return 0
  return 1
}
# R17-4: exit-code combiner preserves scenario failures AND cleanup failures.
combine_rc() { if [ "${1:-0}" -ne 0 ] || [ "${2:-0}" -ne 0 ]; then echo 1; else echo 0; fi; }
cleanup_test() {
  CLEANUP_RC=0
  reap_failed=0
  if [ -f "$REG" ]; then
    while read -r p k id; do
      valid_pid "$p" || continue
      owned "$p" || continue
      reap "$p" || { CLEANUP_RC=1; reap_failed=1; }
    done < "$REG"
  fi
  # Await release of owned ports (bounded). On timeout WITHHOLD removal.
  i=0; ports_free=0
  while [ "$i" -lt 10 ]; do
    if port_free 4180 && port_free 4173 && port_free 4199; then ports_free=1; break; fi
    sleep 0.2; i=$((i + 1))
  done
  if [ "$ports_free" -ne 1 ]; then
    CLEANUP_RC=1
    echo "CLEANUP: FAIL owned ports not released; root removal withheld"
  elif [ "$reap_failed" -ne 0 ]; then
    echo "CLEANUP: FAIL reap error; root removal withheld"
  else
    remove_root "$WORK" || CLEANUP_RC=1
  fi
  if [ "$CLEANUP_RC" -ne 0 ]; then
    echo "CLEANUP: FAIL (rc=$CLEANUP_RC) fixture root not fully released/removed"
  fi
}
trap cleanup_test EXIT

port_free() {
  local probe_rc
  "$REAL_NODE" -e "const port=$1,s=require('net').createServer();s.once('error',e=>{console.error('PORT_PROBE '+JSON.stringify({port,execPath:process.execPath,code:e.code,errno:e.errno,syscall:e.syscall,address:e.address}));process.exit(1)});s.once('listening',()=>s.close(()=>process.exit(0)));s.listen(port,'127.0.0.1')"
  probe_rc=$?
  if [ "$probe_rc" -ne 0 ]; then
    echo "PORT_PROBE node=$REAL_NODE port=$1 exit=$probe_rc" >&2
    if [ "$IS_WIN" = yes ]; then
      "$PS_BIN" -NoProfile -NonInteractive -Command 'ConvertTo-Json -InputObject @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object {$_.LocalPort -in 4173,4180,4199} | Select-Object LocalAddress,LocalPort,OwningProcess) -Compress' >&2
    fi
  fi
  return "$probe_rc"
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
  cat > "$bin/lsof" <<'EOF'
#!/bin/sh
if [ -n "${BH_FIX_LSOF_CALLS:-}" ]; then echo called >> "$BH_FIX_LSOF_CALLS"; fi
case "$*" in
  '-nP -iTCP:4180 -sTCP:LISTEN -t') pidfile="$BH_FIX_PID4180" ;;
  '-nP -iTCP:4173 -sTCP:LISTEN -t') pidfile="$BH_FIX_PID4173" ;;
  *) echo 'unexpected lsof arguments' >&2; exit 2 ;;
esac
case "${BH_FIX_LSOF_MODE:-normal}" in
  diagnostic) echo 'lsof diagnostic' >&2; exit 1 ;;
  diagnostic-pid) echo 123; echo 'lsof diagnostic' >&2; exit 0 ;;
  whitespace-diagnostic) printf '\n' >&2; exit 1 ;;
  malformed) echo 'not-a-pid'; exit 0 ;;
  mixed) printf '123\ninvalid\n'; exit 0 ;;
  blank-row) printf '123\n\n'; exit 0 ;;
  zero) echo 0; exit 0 ;;
  empty-success) exit 0 ;;
  unexpected-status) exit 2 ;;
  output-no-match) echo 123; exit 1 ;;
  nul) printf '12\0003\n'; exit 0 ;;
  multiple) printf '123\n456\n'; exit 0 ;;
esac
if [ -s "$pidfile" ]; then cat "$pidfile"; exit $?; fi
exit 1
EOF
  cat > "$bin/node" <<EOF
#!/bin/sh
if [ "\$1" = "-p" ] && [ "\$2" = "process.versions.node" ]; then echo "22.4.0"; exit 0; fi
if [ "\$1" = "-p" ] && [ "\$2" = "process.versions.node.split('.')[0]" ]; then echo "22"; exit 0; fi
if [ -n "\${BH_FIX_NODEARGV:-}" ]; then ( IFS='|'; printf 'NODEARGV: %s\n' "\$*" >> "\$BH_FIX_NODEARGV" ); fi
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

# with_env: yes = .env + .env.example; example = .env.example only (init path);
# no = NEITHER file (truly absent config, R17-2).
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
  if [ "$with_env" = yes ]; then
    printf 'BH_FIX_MARKER=loaded-ok\nBH_FIX_INJECT=$(touch %s/pwned)\n' "$root" > "$root/server/.env"
    printf 'BH_FIX_EXAMPLE=placeholder\n' > "$root/server/.env.example"
  elif [ "$with_env" = example ]; then
    printf 'BH_FIX_MARKER=from-example\nBH_FIX_EXAMPLE=placeholder\n' > "$root/server/.env.example"
  fi
  cp "$LAUNCHER" "$root/start-businesshub.command"
  chmod +x "$root/start-businesshub.command"
}

start_sentinel() {
  port="$1"; pidfile="$2"; host="${3:-127.0.0.1}"; ipv6_only="${4:-false}"
  BH_FIX_SENT_PF="$pidfile" "$REAL_NODE" -e "const fs=require('fs');require('http').createServer((q,r)=>r.end('sentinel')).listen({port:$port,host:'$host',ipv6Only:$ipv6_only},()=>fs.writeFileSync(process.env.BH_FIX_SENT_PF,String(process.pid)))" &
  j=$!
  i=0
  while [ "$i" -lt 40 ]; do [ -f "$pidfile" ] && break; sleep 0.1; i=$((i + 1)); done
  if [ -f "$pidfile" ]; then
    p="$(cat "$pidfile")"
    own "$p" native "$(proc_creation "$p")"
  fi
}

check_started() {
  root="$1"; svc="$2"
  f="$root/$svc.pid"
  res=no
  if [ -f "$f" ]; then
    p="$(cat "$f" 2>/dev/null || echo '')"
    if valid_pid "$p"; then
      own "$p" native "$(proc_creation "$p")"
      if alive "$p"; then res=yes; fi
    fi
  fi
  echo "$res" > "$root/started_$svc"
}

# Optional safe evidence: listener identity and HTTP codes, never response bodies.
launcher_snapshot() {
  [ -n "$BH_FIX_SCENARIOS" ] || return 0
  [ "${4:-real}" != job-control ] || return 0
  local snapshot="$BH_FIX_SCENARIOS/$(printf '%s' "${1#"$WORK"/}" | tr '/ ' '__')-$2.txt"
  mkdir -p "$BH_FIX_SCENARIOS"
  {
    echo "stage=$2"
    if [ "$IS_WIN" = yes ]; then
      "$PS_BIN" -NoProfile -NonInteractive -Command 'ConvertTo-Json -InputObject @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in 4173,4180,4199 } | ForEach-Object { $p=Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; [PSCustomObject]@{address=$_.LocalAddress;port=$_.LocalPort;pid=$_.OwningProcess;name=$p.ProcessName} }) -Compress'
    else
      lsof -nP -iTCP:4173 -iTCP:4180 -iTCP:4199 -sTCP:LISTEN 2>/dev/null
    fi
    "$REAL_NODE" -e 'Promise.all([4173,4180].map(async port=>{try{const r=await fetch(`http://127.0.0.1:${port}`,{signal:AbortSignal.timeout(1000)});console.log(`port=${port} http=${r.status}`)}catch{console.log(`port=${port} http=000`)}}))'
    for fact in launcher.code launcher.signal forced started_srv started_app started_child cleaned_by_launcher; do
      [ ! -f "$1/$fact" ] || printf '%s=%s\n' "$fact" "$(cat "$1/$fact")"
    done
  } > "$snapshot" 2>&1
}

run_launcher() {
  root="$1"; log="$2"; use_node_shim="${3:-no}"
  bin="$root/.shims"
  mkdir -p "$root/.home"
  if [ "$use_node_shim" != yes ]; then
    mkdir -p "$root/.realbin"
    cat > "$root/.realbin/node" <<EOF
#!/bin/sh
if [ -n "\${BH_FIX_NODEARGV:-}" ]; then ( IFS='|'; printf 'NODEARGV: %s\n' "\$*" >> "\$BH_FIX_NODEARGV" ); fi
exec "$REAL_NODE" "\$@"
EOF
    chmod +x "$root/.realbin/node"
    path="$root/.realbin:$bin:$PATH"
  else
    path="$bin:$PATH"
  fi
  # Only the explicit job-control fakes use exit-only launchers, never services.
  # Every real scenario must prove executable shims before spawning a launcher.
  if [ "${4:-real}" != job-control ]; then
    expected_node="$root/.realbin/node"
    [ "$use_node_shim" = yes ] && expected_node="$bin/node"
    if [ ! -x "$bin/npm" ] || ! (
      export PATH="$path" HOME="$root/.home"
      "$SH" -c '. "$1"; load_node_paths; command -v node; command -v npm' _ "$root/start-businesshub.command" > "$root/tools.resolved"
    ) || [ "$(cat "$root/tools.resolved")" != "$(printf '%s\n%s' "$expected_node" "$bin/npm")" ]; then
      echo 'FAIL: fixture tool resolution (executable shim npm required; host npm refused)' > "$log"
      echo 126 > "$root/launcher.code"
      return 1
    fi
  fi
  (
    export PATH="$path"
    export HOME="$root/.home"
    export BH_FIX_NPMLOG="$root/npm.log"
    export BH_FIX_NODEARGV="$root/node.argv"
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
  # runner is a direct child HELD by this session (wait-ed below); never signalled.
  own "$runner" job held
  i=0
  while [ "$i" -lt 8 ]; do [ -f "$root/launcher.pid" ] && break; sleep 0.1; i=$((i + 1)); done
  lpid="$(cat "$root/launcher.pid" 2>/dev/null || echo '')"
  if valid_pid "$lpid"; then
    # R17-1: store the identity representation THIS host actually validates.
    sid=""
    if [ "$IS_WIN" = yes ]; then
      w="$(launcher_winpid "$root")"
      if valid_pid "$w"; then sid="$w|$(proc_creation "$w")|$root"; fi
    else
      sid="$(proc_creation "$lpid")"
    fi
    if [ -n "$sid" ]; then own "$lpid" shell "$sid"; fi
  fi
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
  launcher_snapshot "$root" started unused "${4:-real}"
  echo no > "$root/forced"
  echo none > "$root/launcher.signal"
  # R17-3: signal the launcher ONLY through a still-controlled, verified-live identity.
  if valid_pid "$lpid" && owned "$lpid" && controlled_live "$lpid"; then
    if kill "-${BH_FIX_SIGNAL:-TERM}" "$lpid" 2>/dev/null; then echo sent > "$root/launcher.signal"; fi
  else
    echo refused > "$root/launcher.signal"
  fi
  i=0
  while [ "$i" -lt 40 ] && alive "$runner"; do sleep 0.25; i=$((i + 1)); done
  if alive "$runner"; then
    # Timeout: forced fallback. This must NOT count as launcher success.
    echo yes > "$root/forced"
    if valid_pid "$lpid" && owned "$lpid" && controlled_live "$lpid"; then kill -KILL "$lpid" 2>/dev/null || true; fi
    i=0
    while [ "$i" -lt 20 ] && alive "$runner"; do sleep 0.25; i=$((i + 1)); done
  fi
  # R17-3: never enter an unbounded wait while the runner is still live.
  block_rc=0
  if alive "$runner"; then
    echo yes > "$root/runner_timeout"
    echo no > "$root/runner_completed"
    block_rc=1
  else
    echo no > "$root/runner_timeout"
    wait "$runner"; wrc=$?
    printf '%s\n' "$wrc" > "$root/runner.waitrc"
    # R17-4: the runner job ends in `echo $? > launcher.code`, so its SUCCESSFUL
    # wait status is 0; the launcher's own shutdown code (143) is separate
    # evidence in launcher.code. ANY nonzero runner wait (1/2/127/143) is failed
    # completion: no successful stopped/retired markers, ownership retained,
    # scenario and whole-suite exit nonzero.
    if [ "$wrc" -ne 0 ]; then
      echo no > "$root/runner_completed"
      block_rc=1
    else
      echo yes > "$root/runner_completed"
    fi
  fi
  # R17-4: completion evidence BEFORE retirement (alive() needs the registry).
  if [ "$(cat "$root/runner_completed" 2>/dev/null)" = yes ] && ! alive "$runner"; then
    echo yes > "$root/runner_stopped"
  else
    echo no > "$root/runner_stopped"
    block_rc=1
  fi
  if [ "$(cat "$root/runner_completed" 2>/dev/null)" = yes ]; then
    if retire "$runner"; then echo yes > "$root/runner_retired"; else echo no > "$root/runner_retired"; block_rc=1; fi
  else
    echo no > "$root/runner_retired"
  fi
  [ "$block_rc" -eq 0 ]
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
  # R17-3/R17-4: control-flow failures are scenario failures, never silent.
  rc=0
  [ "$(cat "$root/runner_completed" 2>/dev/null)" = yes ] || rc=1
  [ "$(cat "$root/runner_retired" 2>/dev/null)" = yes ] || rc=1
  lcode="$(cat "$root/launcher.code" 2>/dev/null || echo '')"
  case "$lcode" in ''|*[!0-9]*) rc=1 ;; esac
  launcher_snapshot "$root" completed unused "${4:-real}"
  if [ -n "$BH_FIX_SCENARIOS" ] && [ "${4:-real}" != job-control ]; then
    cp "$log" "$BH_FIX_SCENARIOS/$(printf '%s' "${root#"$WORK"/}" | tr '/ ' '__')-run.log"
  fi
  return "$rc"
}

# R17-3: genuine success = services+child started, banner reached, a REQUESTED
# graceful shutdown (signal sent) whose recorded exit equals the expected
# interrupted-wait code, job stopped WITHOUT forced kill, and the launcher's own
# cleanup removed descendants before any fixture fallback.
launcher_success() {
  root="$1"
  for svc in srv app child; do
    [ "$(cat "$root/started_$svc" 2>/dev/null)" = yes ] || return 1
  done
  grep -q '已成功启动' "$root/run.log" 2>/dev/null || return 1
  [ "$(cat "$root/launcher.signal" 2>/dev/null)" = sent ] || return 1
  code="$(cat "$root/launcher.code" 2>/dev/null || echo '')"
  case "$code" in ''|*[!0-9]*) return 1 ;; esac
  [ "$code" -eq "$EXPECTED_SHUTDOWN_CODE" ] || return 1
  [ "$(cat "$root/forced" 2>/dev/null)" = no ] || return 1
  [ "$(cat "$root/runner_stopped" 2>/dev/null)" = yes ] || return 1
  [ "$(cat "$root/runner_retired" 2>/dev/null)" = yes ] || return 1
  [ "$(cat "$root/cleaned_by_launcher" 2>/dev/null)" = yes ] || return 1
  return 0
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

# A foreign HTTP 200 cannot make an exited startup job ready (no ports used).
readiness_exit_case() (
  readiness_case="$1"; readiness_root="$2"
  . "${3:-$LAUNCHER}"
  find_root() { printf '%s\n' "$readiness_root"; }
  load_node_paths() { :; }
  node_version_ok() { return 0; }
  require_ports_free() { return 0; }
  init_env_file() { :; }
  install_deps() { :; }
  npm() { return 0; }
  pause_on_exit() { :; }
  open() { :; }
  xdg-open() { :; }
  node() {
    case "$1" in
      -v) echo v26.0.0 ;;
      -e) echo HTTP_200 >> "$readiness_root/events" ;;
    esac
    return 0
  }
  start_server() {
    if [ "$readiness_case" = server ]; then
      (exit 1) &
      readiness_failed=$!
      remember_pid "$readiness_failed"
      wait "$readiness_failed"; echo "FAILED_JOB_EXIT=$?" >> "$readiness_root/events"
    else
      (sleep 30) &
      readiness_backend=$!
      remember_pid "$readiness_backend"
    fi
  }
  start_app() {
    echo FRONTEND_CALLED >> "$readiness_root/events"
    (exit 1) &
    readiness_failed=$!
    remember_pid "$readiness_failed"
    wait "$readiness_failed"; echo "FAILED_JOB_EXIT=$?" >> "$readiness_root/events"
    # Release only the held test backend so the old launcher also finishes.
    if [ -n "${readiness_backend:-}" ]; then cleanup; wait "$readiness_backend" || true; fi
  }
  node -e 'fetch("fixture-http-200")'
  main
)
for READINESS_CASE in server app; do
  READINESS_ROOT="$WORK/ready-$READINESS_CASE"
  mkdir -p "$READINESS_ROOT/server"
  readiness_exit_case "$READINESS_CASE" "$READINESS_ROOT" > "$READINESS_ROOT/run.log" 2>&1 < /dev/null
  READINESS_CODE=$?
  [ "$READINESS_CODE" -eq 1 ]; check $? "readiness $READINESS_CASE: exited own job refuses startup with exit 1"
  grep -q '^FAILED_JOB_EXIT=1$' "$READINESS_ROOT/events"; check $? "readiness $READINESS_CASE: actual own child exited 1"
  grep -q '^HTTP_200$' "$READINESS_ROOT/events"; check $? "readiness $READINESS_CASE: foreign HTTP remains 200"
  ! grep -q '已成功启动' "$READINESS_ROOT/run.log"; check $? "readiness $READINESS_CASE: no success banner"
  if [ "$READINESS_CASE" = server ]; then
    ! grep -q '^FRONTEND_CALLED$' "$READINESS_ROOT/events"
  else
    grep -q '^FRONTEND_CALLED$' "$READINESS_ROOT/events"
  fi
  check $? "readiness $READINESS_CASE: frontend only reached after live backend"
done

# Runtime ownership regressions: execute the launcher's registration and cleanup
# with synthetic job-table/stop functions. No real process is signalled.
for JOB_CASE in live ended reused unknown; do
  (
    source "$LAUNCHER"
    ACTIVE_JOBS=424242; JOBS_RC=0; STOPS=0; SIGNALS=0
    jobs() { printf '%s\n' "$ACTIVE_JOBS"; return "$JOBS_RC"; }
    kill() { case "$1" in -0) [ "$JOB_CASE" != ended ] ;; *) SIGNALS=$((SIGNALS + 1)); return 1 ;; esac; }
    kill_own_tree() { [ "$1" = 424242 ] || return 1; STOPS=$((STOPS + 1)); }
    remember_pid 424242
    [ "$BH_OWN_PIDS" = ' 424242' ] || exit 1
    EXPECTED=0
    case "$JOB_CASE" in
      live) EXPECTED=1 ;;
      ended) ACTIVE_JOBS='' ;;
      reused) ACTIVE_JOBS=999999 ;;
      unknown) JOBS_RC=1 ;;
    esac
    cleanup >/dev/null
    [ "$STOPS" -eq "$EXPECTED" ] && [ "$SIGNALS" -eq 0 ] && [ -z "$BH_OWN_PIDS" ] || exit 1
    cleanup >/dev/null
    [ "$STOPS" -eq "$EXPECTED" ] && [ "$SIGNALS" -eq 0 ]
  )
  check $? "runtime ownership: $JOB_CASE stop request count, stale records cleared, repeat cleanup safe (fake)"
done
(
  source "$LAUNCHER"
  # An unrelated running job or an unreadable table cannot establish ownership.
  jobs() { echo 999999; }
  remember_pid 424242
  [ -z "$BH_OWN_PIDS" ] || exit 1
  jobs() { echo 424242; return 1; }
  remember_pid 424242
  [ -z "$BH_OWN_PIDS" ]
)
check $? "runtime ownership: unconfirmed job registration skipped (fake)"

# O2: exercise each actual launch branch with data on the PARENT's stdin.
# Removing only the new redirects is the distinguishing inherited-input control.
for O2_PATH in server-env server-plain app; do
  O2_ROOT="$WORK/stdin-$O2_PATH"
  mkdir -p "$O2_ROOT/server" "$O2_ROOT/app/node_modules/.bin" "$O2_ROOT/bin"
  [ "$O2_PATH" != server-env ] || : > "$O2_ROOT/server/.env"
  printf '#!%s\nif IFS= read -r value; then printf "READ=%%s\\n" "$value"; else echo READ=EOF; fi\necho reader-stdout\necho reader-stderr >&2\n' "$SH" > "$O2_ROOT/bin/node"
  cp "$O2_ROOT/bin/node" "$O2_ROOT/app/node_modules/.bin/vite"
  chmod +x "$O2_ROOT/bin/node" "$O2_ROOT/app/node_modules/.bin/vite"
  sed 's/) < \/dev\/null \&/) \&/' "$LAUNCHER" > "$O2_ROOT/inherited.command"
  for O2_VARIANT in inherited fixed; do
    O2_SOURCE="$LAUNCHER"
    [ "$O2_VARIANT" != inherited ] || O2_SOURCE="$O2_ROOT/inherited.command"
    printf 'parent-marker-%s\n' "$O2_PATH" | PATH="$O2_ROOT/bin:$PATH" "$SH" -c '
      . "$1"
      set -m
      case "$3" in app) start_app "$2" ;; *) start_server "$2" ;; esac
      wait
    ' _ "$O2_SOURCE" "$O2_ROOT" "$O2_PATH" > "$O2_ROOT/$O2_VARIANT.log" 2>&1
    check $? "O2 stdin $O2_PATH $O2_VARIANT: actual launch exits 0"
    O2_READ="parent-marker-$O2_PATH"
    [ "$O2_VARIANT" != fixed ] || O2_READ=EOF
    grep -qx "READ=$O2_READ" "$O2_ROOT/$O2_VARIANT.log"
    check $? "O2 stdin $O2_PATH $O2_VARIANT: READ=$O2_READ"
    grep -qx reader-stdout "$O2_ROOT/$O2_VARIANT.log" && grep -qx reader-stderr "$O2_ROOT/$O2_VARIANT.log"
    check $? "O2 stdin $O2_PATH $O2_VARIANT: stdout and stderr preserved"
  done
done

# Only recording functions see these synthetic PIDs; no real signals are sent.
for O2_JOB in stopped stopped-unowned running-error stopped-error ended-after-term group-fallback descendant-fallback descendant-group descendant-unrelated descendant-lost descendant-root-loss descendant-ancestry-loss; do
  (
    . "$LAUNCHER"
    ACTIVE=running; REQUESTS=''; BH_OWN_PIDS=' 424242'
    CHILD_PRESENT=yes; CHILD_STOPPED=yes; CHILD_TERM=no; CHILD_ENDED=no
    jobs() {
      case "$O2_JOB:$1" in running-error:-pr|stopped-error:-ps) return 1 ;; esac
      [ ! -f "$WORK/$O2_JOB.lost" ] || return 1
      case "$ACTIVE:$1" in running:-pr|stopped:-ps) echo 424242 ;; esac
    }
    pgrep() {
      case "$O2_JOB" in descendant-*) ;; *) return 1 ;; esac
      [ "$CHILD_PRESENT" = yes ] || return 1
      if [ "$2" = 424242 ]; then
        # The first lookup finds a child; a subsequent lookup can lose ancestry.
        if [ "$O2_JOB" = descendant-unrelated ]; then
          [ ! -f "$WORK/$O2_JOB.seen" ] || return 1
          : > "$WORK/$O2_JOB.seen"
        fi
        echo 424243
      else
        [ "$O2_JOB" != descendant-lost ] || : > "$WORK/$O2_JOB.lost"
        return 1
      fi
    }
    kill() {
      REQUESTS="$REQUESTS $*"
      case "$O2_JOB:$1" in ended-after-term:-TERM) ACTIVE=ended ;; esac
      if [ "$2" = 424243 ]; then
        case "$1" in
          -TERM)
            CHILD_TERM=yes
            case "$O2_JOB" in
              descendant-root-loss) ACTIVE=ended ;;
              descendant-ancestry-loss) CHILD_PRESENT=no ;;
            esac ;;
          -CONT)
            if [ "$CHILD_STOPPED" = yes ] && [ "$CHILD_TERM" = yes ]; then CHILD_ENDED=yes; fi ;;
        esac
      fi
      # Model the root exiting immediately on TERM, with the child in another
      # stopped group: only a prior child CONT can execute its pending TERM.
      if [ "$O2_JOB" = descendant-group ] && [ "$1" = -TERM ] && [ "$2" = -- ]; then ACTIVE=ended; fi
      case "$O2_JOB:$2" in group-fallback:--|descendant-fallback:--) return 1 ;; esac
      return 0
    }
    case "$O2_JOB" in
      stopped|stopped-unowned)
        ACTIVE=stopped; BH_OWN_PIDS=''; remember_pid 424242
        [ "$BH_OWN_PIDS" = ' 424242' ] || exit 1
        [ "$O2_JOB" != stopped-unowned ] || BH_OWN_PIDS='' ;;
    esac
    cleanup >/dev/null
    case "$O2_JOB" in
      stopped) [ "$REQUESTS" = ' -TERM -- -424242 -CONT -- -424242' ] ;;
      stopped-unowned|running-error|stopped-error) [ -z "$REQUESTS" ] ;;
      ended-after-term) [ "$REQUESTS" = ' -TERM -- -424242' ] ;;
      group-fallback) [ "$REQUESTS" = ' -TERM -- -424242 -TERM 424242 -CONT -- -424242 -CONT 424242' ] ;;
      descendant-fallback) [ "$REQUESTS" = ' -TERM 424243 -CONT 424243 -TERM -- -424242 -TERM 424242 -CONT -- -424242 -CONT 424242' ] ;;
      descendant-group) [ "$REQUESTS" = ' -TERM 424243 -CONT 424243 -TERM -- -424242' ] && [ "$CHILD_ENDED" = yes ] ;;
      descendant-unrelated) [ "$REQUESTS" = ' -TERM -- -424242 -CONT -- -424242' ] ;;
      descendant-lost) [ -z "$REQUESTS" ] ;;
      descendant-root-loss) [ "$REQUESTS" = ' -TERM 424243' ] ;;
      descendant-ancestry-loss) [ "$REQUESTS" = ' -TERM 424243 -TERM -- -424242 -CONT -- -424242' ] ;;
    esac || exit 1
    BEFORE="$REQUESTS"; cleanup >/dev/null
    [ "$BEFORE" = "$REQUESTS" ] && [ -z "$BH_OWN_PIDS" ]
  )
  check $? "O2 ownership $O2_JOB: per-signal validation / scoped fallback / repeat cleanup (recording only)"
done

# Process identity and STOP evidence are independent of launcher ownership.
O2_COMMON="$WORK/o2-child.sh"
cat > "$O2_COMMON" <<'O2_COMMON'
if ! type -P sleep >/dev/null 2>&1; then
  sleep() { read -t "$1" -r _ < /dev/zero || :; }
fi

# Result fields: parent, group, state, birth. Status 2 means confirmed absent.
child_snapshot() {
  local target="$1" row pid parent group state birth found=1
  if [ -r "/proc/$$/stat" ]; then
    if [ ! -e "/proc/$target" ]; then
      [ -r /proc ] && [ -x /proc ] && return 2
      return 1
    fi
    IFS= read -r row < "/proc/$target/stat" || return 1
    set -- ${row##*) }
    [ "$#" -ge 20 ] || return 1
    printf '%s %s %s %s\n' "$2" "$3" "$1" "${20}"
  else
    row="$(LC_ALL=C ps -e -o pid= -o ppid= -o pgid= -o stat= -o lstart=)" || return 1
    while read -r pid parent group state birth; do
      [ "$pid" != "$$" ] || found=2
      if [ "$pid" = "$target" ]; then
        [ -n "$birth" ] || return 1
        printf '%s %s %s %s\n' "$parent" "$group" "$state" "$birth"
        return 0
      fi
    done <<< "$row"
    return "$found"
  fi
}

bind_child() {
  local parent group state
  read -r parent group state CHILD_BIRTH <<< "$(child_snapshot "$1")"
  [ "$parent" = "$2" ] && [ "$group" = "$1" ] && [ -n "$CHILD_BIRTH" ] || return 1
  CHILD_PID="$1"; CHILD_PARENT="$2"
  printf 'bound pid=%s ppid=%s pgid=%s stat=%s birth=%s\n' "$1" "$2" "$group" "$state" "$CHILD_BIRTH"
}

same_child() {
  local parent group state birth
  read -r parent group state birth <<< "$(child_snapshot "$CHILD_PID")"
  [ "$parent" = "$CHILD_PARENT" ] && [ "$group" = "$CHILD_PID" ] && [ "$birth" = "$CHILD_BIRTH" ] || return 1
  CHILD_STATE="$state"
}

wait_file() {
  local n
  for ((n=0; n<40; n++)); do
    [ ! -s "$1" ] || return 0
    sleep 0.05
  done
  return 1
}

stop_child() {
  local pid="$1" receipt="$2" n jobs_rc listed stat_rc=0 stat=
  same_child && builtin kill -STOP "$pid" || return 1
  for ((n=0; n<40; n++)); do
    builtin jobs -ps > "$receipt.jobs" 2> "$receipt.stderr"; jobs_rc=$?
    grep -qx "$pid" "$receipt.jobs"; listed=$?
    if same_child; then stat="$CHILD_STATE"; stat_rc=0; else stat=; stat_rc=1; fi
    if [ "${O2_OS:-}" = Darwin ]; then
      stat="$(ps -o stat= -p "$pid" 2>> "$receipt.stderr")"; stat_rc=$?
      stat=${stat//[[:space:]]/}
      same_child || stat_rc=1
    fi
    printf 'pid=%s attempt=%s jobs_rc=%s listed_rc=%s stat_rc=%s stat=[%s] jobs=[%s]\n' \
      "$pid" "$n" "$jobs_rc" "$listed" "$stat_rc" "$stat" "$(cat "$receipt.jobs")" >> "$receipt.log"
    if [ "$jobs_rc" -eq 0 ] && [ "$stat_rc" -eq 0 ] && [[ "$stat" == T* ]]; then
      if [ "$listed" -eq 0 ] || { [ "${O2_OS:-}" = Darwin ] && [ ! -s "$receipt.jobs" ]; }; then
        printf '%s\n' "$pid" > "$receipt"
        return 0
      fi
    fi
    sleep 0.05
  done
  return 1
}

record_signal() {
  local rc=1 sig="$1" target="${!#}"
  case "$sig" in
    -TERM) TERM_REQUESTS=$((TERM_REQUESTS + 1)) ;;
    -CONT) CONT_REQUESTS=$((CONT_REQUESTS + 1)) ;;
    *) return 1 ;;
  esac
  if [ "$SIGNAL_MODE" = stopped ]; then
    case "$target" in
      "$CHILD_PID"|"-$CHILD_PID")
        if same_child; then builtin kill "$@"; rc=$?; fi ;;
    esac
  fi
  printf 'signal=%s target=%s rc=%s\n' "$sig" "$target" "$rc" >> "$SIGNAL_LOG"
  return "$rc"
}

measure_cleanup() {
  local rc
  TERM_REQUESTS=0; CONT_REQUESTS=0; SIGNAL_LOG="$1.signals"
  : > "$SIGNAL_LOG"
  cleanup; rc=$?
  printf 'cleanup=%s rc=%s TERM=%s CONT=%s registry=[%s]\n' \
    "$1" "$rc" "$TERM_REQUESTS" "$CONT_REQUESTS" "$BH_OWN_PIDS"
  [ "$rc" -eq 0 ] && [ -z "$BH_OWN_PIDS" ]
}

zero_cleanup() {
  measure_cleanup "$1" && [ "$TERM_REQUESTS" -eq 0 ] && [ "$CONT_REQUESTS" -eq 0 ]
}
O2_COMMON

O2="$WORK/o2-completion"
mkdir -p "$O2"
cat > "$O2/closed.sh" <<'O2_COMPLETE'
. "$1"
. "$2"
O2=$3
O2_OS="$(uname -s)"
set -m
printf 'run=%s os=%s shell=%s version=%s flags=%s parent=%s\n' "$O2" "$O2_OS" "$BASH" "$BASH_VERSION" "$-" "$$"
"$BASH" --version
set -o
cksum "$4" "$1"
declare -f remember_pid job_active own_job_active kill_own_tree cleanup
set -x
[ -z "$BH_OWN_PIDS" ] && [ "$(type -t jobs)" = builtin ] || exit 1
builtin jobs -p > "$O2/initial" || exit 1
[ ! -s "$O2/initial" ] || exit 1
if [ "$O2_OS" = Darwin ]; then
  mkfifo "$O2/ready" "$O2/release" "$O2/completion" || exit 1
  # Hold each FIFO open through the rendezvous. Only the child keeps a
  # completion writer once it has announced readiness.
  exec 5<>"$O2/completion" 6<>"$O2/ready" 7<>"$O2/release" || exit 1
  exec 8<"$O2/completion" || exit 1
fi
(
  if [ "$O2_OS" = Darwin ]; then
    exec 9>"$O2/completion" 5>&- 8<&- || exit 1
    printf 'ready\n' >&6
    IFS= read -t 5 -r release <&7 && [ "$release" = release ] || exit 1
  else
    printf 'ready\n' > "$O2/ready"
    wait_file "$O2/release" && read -r release < "$O2/release" && [ "$release" = release ] || exit 1
  fi
  exit 42
) & p=$!
printf '%s %s\n' "$$" "$p" > "$O2/target"
if [ "$O2_OS" = Darwin ]; then
  IFS= read -t 2 -r ready <&6 && [ "$ready" = ready ] || exit 1
else
  wait_file "$O2/ready" && grep -qx ready "$O2/ready" || exit 1
fi
exec 5>&-
remember_pid "$p"
[ "$BH_OWN_PIDS" = " $p" ] || exit 1
builtin jobs -pr > "$O2/before-running" 2> "$O2/before-running.stderr"; rc=$?
printf '%s\n' "$rc" > "$O2/before-running.rc"
[ "$rc" -eq 0 ] && [ "$(cat "$O2/before-running")" = "$p" ] || exit 1
wait_file "$O2/bound" && grep -qx "$p" "$O2/bound" || exit 1
if [ "$O2_OS" = Darwin ]; then
  printf 'release\n' >&7
  IFS= read -t 2 -r line <&8; eof_rc=$?
  printf 'source=fifo rc=%s payload=[%s]\n' "$eof_rc" "$line" > "$O2/eof"
  [ "$eof_rc" -eq 1 ] && [ -z "$line" ] || exit 1
else
  printf 'release\n' > "$O2/release"
  wait_file "$O2/eof" && grep -Fxq 'source=pipe rc=1 payload=[]' "$O2/eof" || exit 1
fi
wait_file "$O2/exited" && grep -qx "$p" "$O2/exited" || exit 1

all="$(jobs -p 2>"$O2/sub-all.stderr")"; all_rc=$?
running="$(jobs -pr 2>"$O2/sub-running.stderr")"; running_rc=$?
stopped="$(jobs -ps 2>"$O2/sub-stopped.stderr")"; stopped_rc=$?
printf 'all=[%s] rc=%s running=[%s] rc=%s stopped=[%s] rc=%s\n' \
  "$all" "$all_rc" "$running" "$running_rc" "$stopped" "$stopped_rc" > "$O2/sub-receipt"
builtin jobs -p > "$O2/direct-all" 2> "$O2/direct-all.stderr"; direct_all_rc=$?
builtin jobs -pr > "$O2/direct-running" 2> "$O2/direct-running.stderr"; direct_running_rc=$?
builtin jobs -ps > "$O2/direct-stopped" 2> "$O2/direct-stopped.stderr"; direct_stopped_rc=$?
printf 'after substitutions: all=%s running=%s stopped=%s\n' \
  "$direct_all_rc" "$direct_running_rc" "$direct_stopped_rc" > "$O2/direct-receipt"

SIGNAL_MODE=none
kill() { record_signal "$@"; }
registry="$BH_OWN_PIDS"
zero_cleanup "$O2/real-first"; first_rc=$?
zero_cleanup "$O2/real-second"; second_rc=$?
builtin wait "$p"; child_rc=$?
printf 'first explicit wait pid=%s rc=%s\n' "$p" "$child_rc"
reads_ok=1
if [ "$all_rc:$running_rc:$stopped_rc:$direct_all_rc:$direct_running_rc:$direct_stopped_rc" = 0:0:0:0:0:0 ] &&
   [ -z "$running$stopped" ] && [ ! -s "$O2/direct-running" ] && [ ! -s "$O2/direct-stopped" ] &&
   { [ ! -s "$O2/direct-all" ] || [ "$(cat "$O2/direct-all")" = "$p" ]; }; then
  reads_ok=0
fi
if [ "$reads_ok:$first_rc:$second_rc:$child_rc" = 0:0:0:42 ] && [ "$registry" = " $p" ]; then
  if [ "$all" = "$p" ]; then
    printf 'STRICT_RETAINED original_all=true\n' > "$O2/53"
  elif [ "$O2_OS" = Darwin ] && [ "$BASH" = /bin/bash ] &&
       [ "${BASH_VERSINFO[0]}.${BASH_VERSINFO[1]}" = 3.2 ] &&
       [[ "$-" == *m* && "$-" != *i* ]] && [ -z "$all" ] && [ ! -s "$O2/direct-all" ]; then
    printf 'MAC32_EMPTY_EQUIVALENT original_all=false\n' > "$O2/53-pending"
  fi
fi

# Waited real child control, then isolate only the modeled jobs inputs.
if [ "$child_rc" -eq 42 ]; then
  BH_OWN_PIDS=" $p"
  zero_cleanup "$O2/waited"
  waited_rc=$?
  (
    jobs() {
      case "$1:$state" in
        -p:*|-pr:running) printf '%s\n' "$p" ;;
        -pr:completed|-ps:*) return 0 ;;
        *) return 1 ;;
      esac
    }
    state=running
    [ -z "$BH_OWN_PIDS" ] || exit 1
    remember_pid "$p"
    [ "$BH_OWN_PIDS" = " $p" ] || exit 1
    state=completed
    ma="$(jobs -p)"; ma_rc=$?
    mr="$(jobs -pr)"; mr_rc=$?
    ms="$(jobs -ps)"; ms_rc=$?
    job_active "$p"; active_rc=$?
    printf 'model all=[%s] rc=%s running=[%s] rc=%s stopped=[%s] rc=%s job_active_rc=%s\n' \
      "$ma" "$ma_rc" "$mr" "$mr_rc" "$ms" "$ms_rc" "$active_rc"
    zero_cleanup "$O2/model-first"; model_first_rc=$?
    zero_cleanup "$O2/model-second"; model_second_rc=$?
    [ "$ma_rc:$mr_rc:$ms_rc:$active_rc:$model_first_rc:$model_second_rc" = 0:0:0:1:0:0 ] &&
      [ "$ma" = "$p" ] && [ -z "$mr$ms" ]
  )
  model_rc=$?
  if [ "$waited_rc:$model_rc" = 0:0 ]; then
    printf 'waited=pass model=pass\n' > "$O2/420"
    if [ -s "$O2/53-pending" ]; then mv "$O2/53-pending" "$O2/53"; fi
  fi
fi
O2_COMPLETE

o2_observer() {
  local parent p row rc line n
  wait_file "$O2/target" && read -r parent p < "$O2/target" || return 1
  valid_pid "$parent" && valid_pid "$p" && bind_child "$p" "$parent" || return 1
  printf '%s\n' "$p" > "$O2/bound"
  if [ "$(uname -s)" != Darwin ]; then
    IFS= read -t 5 -r line; rc=$?
    printf 'source=pipe rc=%s payload=[%s]\n' "$rc" "$line" > "$O2/eof"
    [ "$rc" -eq 1 ] && [ -z "$line" ] || return 1
  fi
  for ((n=0; n<80; n++)); do
    row="$(child_snapshot "$p")"; rc=$?
    printf 'sample=%s pid=%s rc=%s row=[%s]\n' "$n" "$p" "$rc" "$row"
    if [ "$rc" -eq 2 ]; then
      printf '%s\n' "$p" > "$O2/exited"
      return 0
    fi
    [ "$rc" -eq 0 ] || return 1
    read -r parent group state birth <<< "$row"
    [ "$parent:$group:$birth" = "$CHILD_PARENT:$p:$CHILD_BIRTH" ] || return 1
    if [[ "$state" == Z* ]]; then
      printf '%s\n' "$p" > "$O2/exited"
      return 0
    fi
    sleep 0.025
  done
  return 1
}

# The observer is a sibling launched by this outer pipeline. On worker1
# the pipe carries EOF because Git for Windows does not provide mkfifo.
. "$O2_COMMON"
(
  exec "$SH" -c '. "$5/closed.sh"' _ "$LAUNCHER" "$O2_COMMON" "$O2" "$0" "$O2" \
    5>&1 > "$O2/parent.log" 2>&1
) | o2_observer > "$O2/observer.log" 2>&1
O2_STATUS=("${PIPESTATUS[@]}")
cat "$O2/observer.log" "$O2/parent.log"
for receipt in eof sub-receipt direct-receipt 53 420; do
  [ ! -f "$O2/$receipt" ] || cat "$O2/$receipt"
done
printf 'O2 completion parent_rc=%s observer_rc=%s\n' "${O2_STATUS[@]}"
[ "${O2_STATUS[*]}" = '0 0' ] && [ -s "$O2/53" ]
check $? "O2 retained completed job: actual retained-entry preconditions, TERM=0 CONT=0"
[ "${O2_STATUS[*]}" = '0 0' ] && [ -s "$O2/420" ]
check $? "#420 O2 completed job: waited real child and modeled retained entry both zero-signal"

# A fresh shell avoids inheriting the harness job table.
"$SH" -c '
  . "$1"
  . "$3"
  WORK="$2"
  O2_OS="$(uname -s)"
  set -m
  (trap "echo TERM:0 > \"$WORK/stopped-ended\"; exit 0" TERM
   echo ready > "$WORK/stopped-ready"
   SECONDS=0
   while [ "$SECONDS" -lt 8 ]; do read -t 1 -r _ < /dev/zero || :; done
   exit 1) & p=$!
  wait_file "$WORK/stopped-ready" && bind_child "$p" "$$" || exit 1
  stop_child "$p" "$WORK/stopped"; stopped_rc=$?
  remember_pid "$p"
  [ "$BH_OWN_PIDS" = " $p" ]; registered_rc=$?
  SIGNAL_MODE=stopped
  kill() { record_signal "$@"; }
  measure_cleanup "$WORK/stopped-first"; cleanup_rc=$?
  term=$TERM_REQUESTS; cont=$CONT_REQUESTS
  ! builtin kill -0 "$p" 2>/dev/null; ended_rc=$?
  if [ "$ended_rc" -ne 0 ]; then
    # Failure recovery is independent of the scored production cleanup.
    if same_child; then builtin kill -TERM "$p"; fi
    if same_child; then builtin kill -CONT "$p"; fi
    zero_cleanup "$WORK/stopped-repeat"
    exit 1
  fi
  builtin wait "$p"; child_rc=$?
  zero_cleanup "$WORK/stopped-repeat"; repeat_rc=$?
  printf "O2 stopped: stopped_rc=%s registered_rc=%s cleanup_rc=%s TERM=%s CONT=%s ended_rc=%s child_rc=%s repeat_rc=%s\n" \
    "$stopped_rc" "$registered_rc" "$cleanup_rc" "$term" "$cont" "$ended_rc" "$child_rc" "$repeat_rc"
  [ "$stopped_rc:$registered_rc:$cleanup_rc:$ended_rc:$child_rc:$repeat_rc" = 0:0:0:0:0:0 ] &&
    [ "$term" -gt 0 ] &&
    grep -Eq "^signal=-TERM target=-?$p rc=0$" "$WORK/stopped-first.signals" &&
    { grep -Eq "^signal=-CONT target=-?$p rc=0$" "$WORK/stopped-first.signals" ||
      { [[ "$O2_OS" == MINGW* || "$O2_OS" == MSYS* || "$O2_OS" == CYGWIN* ]] &&
        [ "$cont" -eq 0 ] && printf "worker1: stopped child exited on TERM before CONT\n"; }; } &&
    grep -qx TERM:0 "$WORK/stopped-ended"
' _ "$LAUNCHER" "$WORK" "$O2_COMMON" > "$WORK/stopped-run.log" 2>&1
O2_STOP_RC=$?
cat "$WORK/stopped-run.log"
check "$O2_STOP_RC" "O2 actual stopped owned child: stopped registration, TERM/CONT exit, repeated cleanup"
if [ -n "$BH_FIX_SCENARIOS" ]; then
  mkdir -p "$BH_FIX_SCENARIOS/o2"
  mkdir -p "$BH_FIX_SCENARIOS/o2/completion"
  for receipt in "$O2"/*; do
    [ ! -f "$receipt" ] || cp "$receipt" "$BH_FIX_SCENARIOS/o2/completion/"
  done
  cp "$O2_COMMON" "$WORK"/stopped* "$BH_FIX_SCENARIOS/o2/"
fi

# Real registration and EXIT races: use the actual launch functions and job
# ownership checks. Each synthetic service expires itself; no foreign PID is
# ever signalled, and cleanup assertions precede any fixture fallback.
RACE="$WORK/signal-races"
mkdir -p "$RACE"
start_sentinel 4199 "$RACE/pid4199"
RACE_SENTINEL="$(cat "$RACE/pid4199")"
for RACE_CASE in server-HUP-direct server-TERM-direct server-INT-direct app-HUP-direct app-TERM-direct app-INT-direct server-HUP-group server-TERM-group server-INT-group app-HUP-group app-TERM-group app-INT-group early-server-HUP-direct early-server-HUP-group tail-server-HUP-direct tail-server-HUP-group cleanup-first cleanup-between cleanup-fail; do
  RACE_ROOT="$RACE/$RACE_CASE"
  mkdir -p "$RACE_ROOT/server" "$RACE_ROOT/app/node_modules/.bin" "$RACE_ROOT/bin"
  cat > "$RACE_ROOT/bin/node" <<EOF
#!$SH
root="$RACE_ROOT"
svc=server
[ "\${PWD##*/}" != app ] || svc=app
# Model startup before a service can install its TERM handler or publish a PID.
case "$RACE_CASE" in early-*|tail-*) read -t 2 -r _ < /dev/zero || : ;; esac
trap 'echo TERM > "\$root/\$svc.ended"; exit 0' TERM
echo \$\$ > "\$root/\$svc.pid"
echo ready > "\$root/\$svc.ready"
SECONDS=0
while [ "\$SECONDS" -lt 12 ]; do read -t 1 -r _ < /dev/zero || :; done
echo expired > "\$root/\$svc.ended"
EOF
  cp "$RACE_ROOT/bin/node" "$RACE_ROOT/app/node_modules/.bin/vite"
  chmod +x "$RACE_ROOT/bin/node" "$RACE_ROOT/app/node_modules/.bin/vite"
  # Isolate the foreground launcher group from the harness and its sentinel.
  set -m
  PATH="$RACE_ROOT/bin:$PATH" "$SH" -c '
    . "$1"
    ROOT="$2"; CASE="$3"; O2_HELPER="$4"; LAUNCH_PID=$$
    if ! type -P sleep >/dev/null 2>&1; then
      sleep() { read -t "$1" -r _ < /dev/zero || true; }
    fi
    find_root() { printf "%s\n" "$ROOT"; }
    load_node_paths() { :; }; node_version_ok() { return 0; }
    require_ports_free() { return 0; }; init_env_file() { :; }; install_deps() { :; }
    npm() { :; }; open() { :; }; pause_on_exit() { :; }
    # Keep main version display from executing the long-lived service shim.
    node_version() { echo 26.0.0; }
    node() { if [ "$1" = -v ]; then echo v26.0.0; else command node "$@"; fi; }
    proc_group() {
      local line rest
      if [ -r "/proc/$1/stat" ]; then
        IFS= read -r line < "/proc/$1/stat" || return 1
        rest=${line#*) }; set -- $rest; REPLY=$3
      else
        REPLY="$(ps -o pgid= -p "$1")" || return 1
        REPLY=${REPLY//[[:space:]]/}
      fi
    }
    eval "$(declare -f finish_registration | sed "1s/finish_registration/race_finish_registration/")"
    finish_registration() {
      # Force a disposable jobs substitution inside the protected registration
      # window, after the parent captured $!, before it records the child.
      local snapshot svc=server
      [ -z "$BH_OWN_PIDS" ] || svc=app
      printf "%s %s\n" "$svc" "$1" >> "$ROOT/spawns"
      snapshot="$(jobs -pr)" || :
      race_finish_registration "$1"
    }
    wait_url() {
      local svc=server n=0
      [ "$1" != http://127.0.0.1:4173 ] || svc=app
      while [ ! -f "$ROOT/$svc.ready" ] && [ "$n" -lt 40 ]; do sleep 0.05; n=$((n + 1)); done
      [ -f "$ROOT/$svc.ready" ] || return 1
      [ "$CASE:$svc" != cleanup-fail:app ]
    }
    jobs() {
      if [ "$1" = -pr ] && [ ! -f "$ROOT/injected" ]; then
        local inject=no signal=HUP svc=server n=0
        case "$CASE" in
          early-server-*) [ "$BH_REGISTERING" -eq 1 ] && [ -z "$BH_OWN_PIDS" ] && inject=yes ;;
          server-*) [ "$BH_REGISTERING" -eq 1 ] && [ -z "$BH_OWN_PIDS" ] && inject=yes; signal="${CASE#server-}"; signal="${signal%%-*}" ;;
          app-*) [ "$BH_REGISTERING" -eq 1 ] && [ -n "$BH_OWN_PIDS" ] && inject=yes; signal="${CASE#app-}"; signal="${signal%%-*}" ;;
          cleanup-first|cleanup-fail) [ -n "${BH_CLEANUP_PIDS:-}" ] && [ -z "$BH_OWN_PIDS" ] && inject=yes ;;
        esac
        if [ "$inject" = yes ]; then
          # Ready cases require a TERM receipt; early cases use the parent PID.
          case "$CASE" in app-*) svc=app ;; esac
          case "$CASE" in
            early-*) [ ! -f "$ROOT/$svc.ready" ] || return 92 ;;
            *)
              while [ ! -f "$ROOT/$svc.ready" ] && [ "$n" -lt 40 ]; do sleep 0.05; n=$((n + 1)); done
              [ -f "$ROOT/$svc.ready" ] || return 1 ;;
          esac
          case "$CASE" in
            *-group)
              local me="${BASHPID:-}" member st members=0 service
              [ -n "$me" ] || me="$(exec "$BASH" -c "echo \$PPID")"
              proc_group "$LAUNCH_PID" && [ "$REPLY" = "$LAUNCH_PID" ] || return 93
              proc_group "$me" && [ "$REPLY" = "$LAUNCH_PID" ] && [ "$me" != "$LAUNCH_PID" ] || return 93
              if [ -d /proc/1 ] || [ -r "/proc/$me/stat" ]; then
                for st in /proc/[0-9]*/stat; do
                  member=${st#/proc/}; member=${member%/stat}
                  proc_group "$member" 2>/dev/null || continue
                  [ "$REPLY" = "$LAUNCH_PID" ] || continue
                  case "$member" in "$LAUNCH_PID"|"$me") members=$((members+1)) ;; *) return 94 ;; esac
                done
              else
                # The observer runs in its own monitored group, so ps cannot
                # appear as an unexpected member of the launcher group.
                set -m
                ps -e -o pid= -o pgid= > "$ROOT/ps-groups" &
                local observer=$!
                builtin wait "$observer" || return 94
                while read -r member service; do
                  [ "$service" = "$LAUNCH_PID" ] || continue
                  case "$member" in "$LAUNCH_PID"|"$me") members=$((members+1)) ;; *) return 94 ;; esac
                done < "$ROOT/ps-groups"
              fi
              [ "$members" -eq 2 ] || return 94
              while read -r service member; do
                proc_group "$member" && [ "$REPLY" = "$member" ] || return 95
              done < "$ROOT/spawns"
              printf "launcher=%s substitution=%s checked_members=%s registering=%s\n" "$LAUNCH_PID" "$me" "$members" "$BH_REGISTERING" > "$ROOT/group-guard"
              trap "echo received > \"$ROOT/delivered\"; exit 87" "$signal" ;;
          esac
          case "$CASE" in
            early-*)
              [ ! -f "$ROOT/$svc.ready" ] || return 92
              printf "service=%s term_ready=no\n" "$svc" > "$ROOT/early" ;;
          esac
          printf "case=%s signal=%s registering=%s own=[%s] snapshot=[%s]\n" "$CASE" "$signal" "$BH_REGISTERING" "$BH_OWN_PIDS" "${BH_CLEANUP_PIDS:-}" > "$ROOT/injected"
          case "$CASE" in
            *-group) builtin kill "-$signal" -- "-$LAUNCH_PID"; return 96 ;;
          esac
          builtin kill "-$signal" "$LAUNCH_PID" || return 1
          echo delivered > "$ROOT/delivered"
        fi
      fi
      # Keep interrupted registration queries failed until registration ends.
      # Reverting only finish_registration must therefore leak the spawned job.
      case "$CASE" in
        *-group) [ "$BH_REGISTERING" -ne 1 ] || [ ! -f "$ROOT/injected" ] || return 1 ;;
      esac
      builtin jobs "$@"
    }
    eval "$(declare -f kill_own_tree | sed "1s/kill_own_tree/race_kill_own_tree/")"
    kill_own_tree() {
      race_kill_own_tree "$1"
      if [ "$CASE" = cleanup-between ] && [ ! -f "$ROOT/injected" ]; then
        printf "case=%s signal=HUP between-roots first=%s snapshot=[%s] stopped=[%s]\n" "$CASE" "$1" "$BH_CLEANUP_PIDS" "$(builtin jobs -ps)" > "$ROOT/injected"
        builtin kill -HUP "$LAUNCH_PID" && echo delivered > "$ROOT/delivered"
      fi
    }
    wait() {
      case "$CASE" in
        cleanup-first|cleanup-between)
          . "$O2_HELPER"
          O2_OS="$(uname -s)"
          bind_child "$app_pid" "$LAUNCH_PID" || exit 98
          if ! stop_child "$app_pid" "$ROOT/stopped" || ! own_job_active "$app_pid"; then
            if same_child; then builtin kill -TERM "$app_pid"; fi
            if same_child; then builtin kill -CONT "$app_pid"; fi
            exit 97
          fi
          builtin kill -TERM "$LAUNCH_PID" ;;
        *) exit 96 ;;
      esac
    }
    tail_inject() {
      [ "$BH_REGISTERING" -eq 1 ] && [ ! -f "$ROOT/injected" ] || return 0
      local current="${BASHPID:-}" svc pid service= member st members=0
      [ -n "$current" ] || current="$(exec "$BASH" -c "echo \$PPID")"
      [ "$current" = "$LAUNCH_PID" ] || return 0
      while read -r svc pid; do [ "$svc" != server ] || service="$pid"; done < "$ROOT/spawns"
      case "$service" in ""|*[!0-9]*) return 95 ;; esac
      [ "$service" -gt 1 ] && [ ! -f "$ROOT/server.ready" ] || return 92
      proc_group "$service" && [ "$REPLY" = "$service" ] || return 93
      proc_group "$LAUNCH_PID" && [ "$REPLY" = "$LAUNCH_PID" ] || return 93
      case "$CASE" in
        *-group)
          if [ -r "/proc/$LAUNCH_PID/stat" ]; then
            for st in /proc/[0-9]*/stat; do
              member=${st#/proc/}; member=${member%/stat}
              proc_group "$member" 2>/dev/null || continue
              [ "$REPLY" = "$LAUNCH_PID" ] || continue
              [ "$member" = "$LAUNCH_PID" ] || return 94
              members=$((members + 1))
            done
          else
            set -m
            ps -e -o pid= -o pgid= > "$ROOT/ps-groups" &
            local observer=$!
            builtin wait "$observer" || return 94
            while read -r member pid; do
              [ "$pid" = "$LAUNCH_PID" ] || continue
              [ "$member" = "$LAUNCH_PID" ] || return 94
              members=$((members + 1))
            done < "$ROOT/ps-groups"
          fi
          [ "$members" -eq 1 ] || return 94
          printf "launcher=%s checked_members=%s registering=%s boundary=BH_REGISTERING=0\n" "$LAUNCH_PID" "$members" "$BH_REGISTERING" > "$ROOT/group-guard" ;;
      esac
      [ ! -f "$ROOT/server.ready" ] || return 92
      printf "service=server term_ready=no\n" > "$ROOT/early"
      printf "case=%s before=BH_REGISTERING=0 registering=%s first=[%s] retry=[%s] parent_spawn=%s own=[%s]\n" "$CASE" "$BH_REGISTERING" "$BH_EXIT_STATUS" "$BH_INTERRUPTED_SPAWN" "$service" "$BH_OWN_PIDS" > "$ROOT/injected"
      case "$CASE" in
        *-group) builtin kill -HUP -- "-$LAUNCH_PID" ;;
        *) builtin kill -HUP "$LAUNCH_PID" ;;
      esac || return 96
      echo delivered > "$ROOT/delivered"
    }
    case "$CASE" in
      tail-*)
        set -T
        # Match the actual production command, not a copied registration body.
        trap "if [[ \"\$BASH_COMMAND\" = BH_REGISTERING=0 ]]; then tail_inject; fi" DEBUG ;;
    esac
    main
  ' _ "$LAUNCHER" "$RACE_ROOT" "$RACE_CASE" "$O2_COMMON" > "$RACE_ROOT/run.log" 2>&1 < /dev/null
  RACE_CODE=$?
  # First operations after return: builtins only, for every recorded child.
  : > "$RACE_ROOT/exit-sample"
  while read -r RACE_SVC RACE_PID; do
    RACE_LIVE=0; builtin kill -0 "$RACE_PID" 2>/dev/null && RACE_LIVE=1
    RACE_END=missing; [ ! -s "$RACE_ROOT/$RACE_SVC.ended" ] || IFS= read -r RACE_END < "$RACE_ROOT/$RACE_SVC.ended"
    printf "service=%s pid=%s live=%s end=%s sentinel_pid=%s sample=immediate-return\n" "$RACE_SVC" "$RACE_PID" "$RACE_LIVE" "$RACE_END" "$RACE_SENTINEL" >> "$RACE_ROOT/exit-sample"
  done < "$RACE_ROOT/spawns"
  set +m
  RACE_EXPECTED=143
  case "$RACE_CASE" in *-HUP-*) RACE_EXPECTED=129 ;; *-INT-*) RACE_EXPECTED=130 ;; cleanup-fail) RACE_EXPECTED=1 ;; esac
  [ "$RACE_CODE" -eq "$RACE_EXPECTED" ]; check $? "race $RACE_CASE: first exit=$RACE_EXPECTED (actual=$RACE_CODE)"
  [ -s "$RACE_ROOT/injected" ] && grep -Eq "^(delivered|received)$" "$RACE_ROOT/delivered"
  check $? "race $RACE_CASE: signal delivered at requested actual jobs/cleanup point"
  cat "$RACE_ROOT/injected" 2>/dev/null || :
  RACE_EXPECTED_SERVICES='server app'
  case "$RACE_CASE" in server-*|early-server-*|tail-server-*) RACE_EXPECTED_SERVICES=server ;; esac
  RACE_END_PATTERN=TERM
  case "$RACE_CASE" in
    early-*|tail-*)
      RACE_END_PATTERN='(TERM|missing)'
      grep -qx 'service=server term_ready=no' "$RACE_ROOT/early"
      check $? "race $RACE_CASE: HUP delivered before service TERM/PID readiness" ;;
  esac
  for RACE_SVC in $RACE_EXPECTED_SERVICES; do
    grep -Eq "^$RACE_SVC [0-9]+$" "$RACE_ROOT/spawns" &&
      grep -Eq "^service=$RACE_SVC pid=[0-9]+ live=0 end=$RACE_END_PATTERN sentinel_pid=$RACE_SENTINEL sample=immediate-return$" "$RACE_ROOT/exit-sample"
    check $? "race $RACE_CASE: $RACE_SVC already gone at launcher exit, before probe wait/teardown/expiry"
  done
  case "$RACE_CASE" in
    server-*|early-server-*|tail-server-*) ! grep -q '^app ' "$RACE_ROOT/spawns"; check $? "race $RACE_CASE: app never spawned after registration signal" ;;
    cleanup-first|cleanup-between) [ -s "$RACE_ROOT/stopped" ]; check $? "race $RACE_CASE: stopped owned app included in cleanup" ;;
  esac
  [ "$(cat "$RACE/pid4199")" = "$RACE_SENTINEL" ] && controlled_live "$RACE_SENTINEL"
  check $? "race $RACE_CASE: unrelated 4199 sentinel same PID and live identity"
  "$REAL_NODE" -e "fetch(\"http://127.0.0.1:4199\",{signal:AbortSignal.timeout(1000)}).then(async r=>process.exit(r.ok && await r.text()===\"sentinel\"?0:1)).catch(()=>process.exit(1))"
  check $? "race $RACE_CASE: same sentinel still serves HTTP on 4199"
  case "$RACE_CASE" in
    tail-*)
      IFS=' ' read -r RACE_SVC RACE_PID < "$RACE_ROOT/spawns"
      grep -Fq "before=BH_REGISTERING=0 registering=1 first=[] retry=[$RACE_PID] parent_spawn=$RACE_PID own=[ $RACE_PID]" "$RACE_ROOT/injected"
      check $? "race $RACE_CASE: actual registration tail injected with parent PID armed"
      case "$RACE_CASE" in
        *-group) grep -q "checked_members=1 registering=1 boundary=BH_REGISTERING=0" "$RACE_ROOT/group-guard" && grep -qx delivered "$RACE_ROOT/delivered"; check $? "race $RACE_CASE: isolated launcher-only group receives HUP" ;;
      esac ;;
    *-group) grep -q "checked_members=2 registering=1" "$RACE_ROOT/group-guard" && grep -qx received "$RACE_ROOT/delivered"; check $? "race $RACE_CASE: isolated group reaches launcher and registration substitution" ;;
  esac
  if [ -n "$BH_FIX_SCENARIOS" ]; then
    mkdir -p "$BH_FIX_SCENARIOS/race-$RACE_CASE"
    cp "$RACE_ROOT/"*.log "$RACE_ROOT/injected" "$BH_FIX_SCENARIOS/race-$RACE_CASE/"
    cp "$RACE_ROOT/exit-sample" "$RACE_ROOT/delivered" "$BH_FIX_SCENARIOS/race-$RACE_CASE/"
    cp "$RACE_ROOT/spawns" "$BH_FIX_SCENARIOS/race-$RACE_CASE/"
    for receipt in "$RACE_ROOT"/stopped*; do
      [ ! -f "$receipt" ] || cp "$receipt" "$BH_FIX_SCENARIOS/race-$RACE_CASE/"
    done
    [ ! -f "$RACE_ROOT/early" ] || cp "$RACE_ROOT/early" "$BH_FIX_SCENARIOS/race-$RACE_CASE/"
    [ ! -f "$RACE_ROOT/group-guard" ] || cp "$RACE_ROOT/group-guard" "$BH_FIX_SCENARIOS/race-$RACE_CASE/"
    printf "actual_exit=%s expected_exit=%s sentinel=%s\n" "$RACE_CODE" "$RACE_EXPECTED" "$RACE_SENTINEL" > "$BH_FIX_SCENARIOS/race-$RACE_CASE/receipt"
  fi
done
reap_pidfile "$RACE/pid4199" || bad "race: owned sentinel cleanup"

# Foreground shell: async shells can inherit ignored INT from their parent.
# Dispatch an actual INT at main's wait; Terminal Ctrl+C remains a Mac gate.
O2_INT="$WORK/int"
mkdir -p "$O2_INT/server"
"$SH" -c '
  . "$1"
  find_root() { echo "$2"; }
  ROOT="$2"
  find_root() { printf "%s\n" "$ROOT"; }
  load_node_paths() { :; }; node_version_ok() { return 0; }
  require_ports_free() { return 0; }; init_env_file() { :; }; install_deps() { :; }
  npm() { :; }; node() { :; }; open() { :; }; wait_url() { return 0; }
  pause_on_exit() { echo UNEXPECTED_PAUSE; }
  start_server() { (read -t 2 -r _ < /dev/zero || :) & remember_pid $!; }
  start_app() { start_server; }
  wait() { builtin kill -INT "$$"; return 99; }
  main
' _ "$LAUNCHER" "$O2_INT" > "$O2_INT/run.log" 2>&1 < /dev/null
O2_INT_CODE=$?
[ "$O2_INT_CODE" -eq 130 ] && grep -q '正在关闭' "$O2_INT/run.log" && ! grep -q UNEXPECTED_PAUSE "$O2_INT/run.log"
check $? "O2 INT: actual signal at main wait prints shutdown, exit 130, no pause"

# --- harness discipline self-tests (no unsafe fallback anywhere) -------------
if alive "" || alive 0 || alive 999999; then rc=1; else rc=0; fi
check $rc "harness alive() rejects empty/zero/unowned PIDs"
NREG="$(wc -l < "$REG")"
if reap "" || reap 0 || reap 999999; then rc=1; else rc=0; fi
check $rc "harness reap() rejects empty/zero/unowned PIDs without signalling"
if [ "$(wc -l < "$REG")" -eq "$NREG" ]; then rc=0; else rc=1; fi
check $rc "harness registry unchanged by rejected reap attempts"

# R17-1 fake: known-ended owned PID => ZERO termination calls (mirrors supervisor probe).
(
  IS_WIN=yes
  TREG="$(mktemp)"; printf '424242 native old\n' > "$TREG"; REG="$TREG"
  TC=0
  alive() { return 1; }
  taskkill() { TC=$((TC + 1)); }
  kill() { TC=$((TC + 1)); }
  kind_of() { echo native; }
  sleep() { :; }
  reap 424242
  rm -f "$TREG" 2>/dev/null
  [ "$TC" -eq 0 ]
)
check $? "R17-1: known-ended owned PID causes zero termination calls (fake)"

# R17-1 fake: controlled LIVE timeout => stopped AND retired from registry.
(
  IS_WIN=yes
  TREG="$(mktemp)"; printf '424242 native old\n' > "$TREG"; REG="$TREG"
  TC=0; LIVE=1
  alive() { [ "$LIVE" -eq 1 ]; }
  controlled_live() { [ "$LIVE" -eq 1 ]; }
  taskkill() { TC=$((TC + 1)); LIVE=0; }
  kind_of() { echo native; }
  sleep() { :; }
  reap 424242
  if [ "$TC" -ge 1 ] && ! grep -q '^424242 ' "$TREG" 2>/dev/null; then rm -f "$TREG" 2>/dev/null; exit 0; fi
  rm -f "$TREG" 2>/dev/null; exit 1
)
check $? "R17-1: controlled live timeout is stopped AND reaped/retired (fake)"

# R17-1 fake: invalid/unowned IDs => zero signals.
(
  TC=0
  taskkill() { TC=$((TC + 1)); }
  kill() { TC=$((TC + 1)); }
  reap "" >/dev/null 2>&1; reap 0 >/dev/null 2>&1; reap 999999 >/dev/null 2>&1
  [ "$TC" -eq 0 ]
)
check $? "R17-1: invalid/unowned IDs cause zero termination calls (fake)"

# R17-1 fake: RECYCLED native PID (live but creation mismatch) => refuse, zero signals, keep record.
(
  IS_WIN=yes
  TREG="$(mktemp)"; printf '424242 native CREATION-A\n' > "$TREG"; REG="$TREG"
  TC=0
  alive() { return 0; }
  proc_creation() { echo "CREATION-B"; }
  taskkill() { TC=$((TC + 1)); }
  kill() { TC=$((TC + 1)); }
  kind_of() { echo native; }
  ident_of() { echo "CREATION-A"; }
  sleep() { :; }
  if reap 424242; then rc=1; else rc=0; fi
  if [ "$TC" -eq 0 ] && grep -q '^424242 ' "$TREG" 2>/dev/null && [ "$rc" -eq 0 ]; then rm -f "$TREG" 2>/dev/null; exit 0; fi
  rm -f "$TREG" 2>/dev/null; exit 1
)
check $? "R17-1: recycled native PID (identity mismatch) refused with zero signals (fake)"

# R17-1 fake: RECYCLED launcher shell PID (Windows pid/creation mismatch) => refuse, zero signals.
(
  IS_WIN=yes
  TREG="$(mktemp)"; printf '777 shell 888|CREATION-A|/tmp/root\n' > "$TREG"; REG="$TREG"
  TC=0
  kill() { case "$1" in -0) return 0 ;; *) TC=$((TC + 1)); return 0 ;; esac; }
  launcher_winpid() { echo 999; }
  proc_creation() { echo "CREATION-A"; }
  kind_of() { echo shell; }
  ident_of() { echo "888|CREATION-A|/tmp/root"; }
  sleep() { :; }
  if reap 777; then rc=1; else rc=0; fi
  if [ "$TC" -eq 0 ] && grep -q '^777 ' "$TREG" 2>/dev/null && [ "$rc" -eq 0 ]; then rm -f "$TREG" 2>/dev/null; exit 0; fi
  rm -f "$TREG" 2>/dev/null; exit 1
)
check $? "R17-1: recycled launcher shell PID refused with zero signals (fake)"

# R17-1 fake: target STILL LIVE after stop => reap fails, record NOT retired.
(
  IS_WIN=yes
  TREG="$(mktemp)"; printf '424242 native old\n' > "$TREG"; REG="$TREG"
  TC=0
  alive() { return 0; }
  controlled_live() { return 0; }
  taskkill() { TC=$((TC + 1)); }
  kind_of() { echo native; }
  sleep() { :; }
  if reap 424242; then rc=1; else rc=0; fi
  if [ "$TC" -ge 1 ] && grep -q '^424242 ' "$TREG" 2>/dev/null && [ "$rc" -eq 0 ]; then rm -f "$TREG" 2>/dev/null; exit 0; fi
  rm -f "$TREG" 2>/dev/null; exit 1
)
check $? "R17-1: still-live target after stop fails reap and is not retired (fake)"

# R17-1 fake: retire failure propagates (not suppressed) even for known-ended.
(
  TREG="$(mktemp)"; printf '424242 native old\n' > "$TREG"; REG="$TREG"
  alive() { return 1; }
  retire() { return 1; }
  if reap 424242; then exit 1; else exit 0; fi
)
check $? "R17-1: retire failure propagates out of reap (fake)"

# Added finding (Role 1) fake: permanently-live owned child + REFUSED termination
# => reap returns nonzero, exactly ONE stop call, registration RETAINED.
(
  IS_WIN=yes
  TREG="$(mktemp)"; printf '424242 native old\n' > "$TREG"; REG="$TREG"
  TC=0
  alive() { return 0; }
  controlled_live() { return 0; }
  taskkill() { TC=$((TC + 1)); return 1; }
  kill() { TC=$((TC + 1)); return 1; }
  kind_of() { echo native; }
  sleep() { :; }
  if reap 424242; then rc=1; else rc=0; fi
  if [ "$TC" -eq 1 ] && grep -q '^424242 ' "$TREG" 2>/dev/null && [ "$rc" -eq 0 ]; then rm -f "$TREG" 2>/dev/null; exit 0; fi
  rm -f "$TREG" 2>/dev/null; exit 1
)
check $? "added: permanently-live owned child with refused stop fails reap, one stop call, record retained (fake)"

# Added finding chain: the REAL reap failing on a permanently-live owned child
# must make cleanup_test nonzero AND the whole-suite exit nonzero even when all
# scenarios previously passed (FAIL=0); original scenario failures preserved.
(
  IS_WIN=yes
  TREG="$(mktemp)"; printf '424242 native old\n' > "$TREG"; REG="$TREG"
  WORK="$(mktemp -d)"; WORK_REAL="$(cd "$WORK" && pwd -P)"
  alive() { return 0; }
  controlled_live() { return 0; }
  taskkill() { return 1; }
  kind_of() { echo native; }
  port_free() { return 0; }
  RMC=0
  remove_root() { RMC=$((RMC + 1)); return 0; }
  sleep() { :; }
  cleanup_test
  c1=$CLEANUP_RC
  suite_prior_success="$(combine_rc 0 "$c1")"
  suite_prior_failure="$(combine_rc 2 "$c1")"
  rm -f "$TREG" 2>/dev/null; rm -rf "$WORK" 2>/dev/null
  [ "$c1" -eq 1 ] && [ "$RMC" -eq 0 ] && [ "$suite_prior_success" -eq 1 ] && [ "$suite_prior_failure" -eq 1 ]
)
check $? "added: real reap failure propagates to cleanup and suite exit incl. prior-success case (fake chain)"

# R17-3 fakes: exit semantics + forced kill + missing signal must fail success.
RT="$WORK/t-stuck"
mkdir -p "$RT"
printf '已成功启动\n' > "$RT/run.log"
for svc in srv app child; do echo yes > "$RT/started_$svc"; done
echo no > "$RT/forced"; echo yes > "$RT/runner_stopped"; echo yes > "$RT/cleaned_by_launcher"; echo yes > "$RT/runner_retired"
echo sent > "$RT/launcher.signal"
if launcher_success "$RT"; then rc=1; else rc=0; fi
check $rc "R17-3: missing launcher exit fails success evaluation (fake)"
echo 'abc' > "$RT/launcher.code"
if launcher_success "$RT"; then rc=1; else rc=0; fi
check $rc "R17-3: malformed launcher exit fails success evaluation (fake)"
echo 999 > "$RT/launcher.code"
if launcher_success "$RT"; then rc=1; else rc=0; fi
check $rc "R17-3: out-of-range launcher exit 999 fails success evaluation (fake)"
echo 1 > "$RT/launcher.code"
if launcher_success "$RT"; then rc=1; else rc=0; fi
check $rc "R17-3: unexpected error exit 1 fails success evaluation (fake)"
echo 0 > "$RT/launcher.code"
if launcher_success "$RT"; then rc=1; else rc=0; fi
check $rc "R17-3: exit 0 without interrupted-wait semantics fails requested-shutdown evaluation (fake)"
echo "$EXPECTED_SHUTDOWN_CODE" > "$RT/launcher.code"; echo yes > "$RT/forced"
if launcher_success "$RT"; then rc=1; else rc=0; fi
check $rc "R17-3: forced fallback kill cannot count as launcher success (fake)"
echo no > "$RT/forced"; echo refused > "$RT/launcher.signal"
if launcher_success "$RT"; then rc=1; else rc=0; fi
check $rc "R17-3: refused/absent shutdown signal cannot count as success (fake)"
echo sent > "$RT/launcher.signal"
if launcher_success "$RT"; then rc=0; else rc=1; fi
check $rc "R17-3: expected exit + sent signal + stopped job + launcher-cleaned trees passes (fake)"

# R17-4 fakes: exit-code propagation.
if [ "$(combine_rc 0 0)" -eq 0 ]; then rc=0; else rc=1; fi
check $rc "R17-4: clean scenarios + clean cleanup => exit 0 (fake)"
if [ "$(combine_rc 2 0)" -eq 1 ]; then rc=0; else rc=1; fi
check $rc "R17-4: scenario failure preserved when cleanup clean (fake)"
if [ "$(combine_rc 0 1)" -eq 1 ]; then rc=0; else rc=1; fi
check $rc "R17-4: cleanup failure nonzero when scenarios clean (fake)"
if [ "$(combine_rc 2 1)" -eq 1 ]; then rc=0; else rc=1; fi
check $rc "R17-4: combined scenario+cleanup failure nonzero (fake)"

# R17-4 fakes: remove_root refuses arbitrary/unowned paths WITHOUT invoking rm.
(
  RC=0
  rm() { RC=$((RC + 1)); }
  if remove_root "" || remove_root "/" || remove_root "/etc" || remove_root "$HOME"; then rc=1; else rc=0; fi
  [ "$RC" -eq 0 ] && [ "$rc" -eq 0 ]
)
check $? "R17-4: remove_root refuses empty/root/unowned paths with zero rm calls (fake)"
RD_TMP="$WORK/own-refused"; mkdir -p "$RD_TMP"
( rm() { return 1; }; if remove_root "$RD_TMP"; then exit 1; else exit 0; fi )
check $? "R17-4: persistent removal failure on owned root is detected (fake rm)"
rm -rf "$RD_TMP" 2>/dev/null
RD_TMP2="$WORK/own-ok"; mkdir -p "$RD_TMP2"
if remove_root "$RD_TMP2"; then rc=0; else rc=1; fi
check $rc "R17-4: successful cleanup removes only its own root (fake)"
if [ ! -d "$RD_TMP2" ]; then rc=0; else rc=1; fi
check $rc "R17-4: own root actually gone after successful removal (fake)"

# R17-4 fakes: cleanup WIRING — port-release timeout sets CLEANUP_RC and WITHHOLDS removal.
(
  REG="$(mktemp)"; : > "$REG"
  WORK="$(mktemp -d)"; WORK_REAL="$(cd "$WORK" && pwd -P)"
  RMC=0
  port_free() { return 1; }
  remove_root() { RMC=$((RMC + 1)); return 0; }
  sleep() { :; }
  cleanup_test
  [ "$CLEANUP_RC" -eq 1 ] && [ "$RMC" -eq 0 ]
)
check $? "R17-4: port-release timeout sets CLEANUP_RC and withholds root removal (fake wiring)"

# R17-4 fakes: cleanup WIRING — reap failure sets CLEANUP_RC and WITHHOLDS removal.
(
  REG="$(mktemp)"; printf '424242 native old\n' > "$REG"
  WORK="$(mktemp -d)"; WORK_REAL="$(cd "$WORK" && pwd -P)"
  RMC=0
  reap() { return 1; }
  port_free() { return 0; }
  remove_root() { RMC=$((RMC + 1)); return 0; }
  cleanup_test
  [ "$CLEANUP_RC" -eq 1 ] && [ "$RMC" -eq 0 ]
)
check $? "R17-4: reap failure sets CLEANUP_RC and withholds root removal (fake wiring)"

# R17-4 fakes: cleanup WIRING — removal failure sets CLEANUP_RC; scenario failure preserved.
(
  REG="$(mktemp)"; : > "$REG"
  WORK="$(mktemp -d)"; WORK_REAL="$(cd "$WORK" && pwd -P)"
  port_free() { return 0; }
  remove_root() { return 1; }
  cleanup_test
  [ "$CLEANUP_RC" -eq 1 ] && [ "$(combine_rc 3 "$CLEANUP_RC")" -eq 1 ]
)
check $? "R17-4: removal failure sets CLEANUP_RC and preserves scenario failure (fake wiring)"

# R17-1 fake: failing liveness tool => alive=2 (failure), reap refuses, zero signals.
(
  IS_WIN=yes
  TREG="$(mktemp)"; printf '424242 native old\n' > "$TREG"; REG="$TREG"
  TC=0
  kind_of() { echo native; }
  tasklist() { return 127; }
  taskkill() { TC=$((TC + 1)); }
  kill() { TC=$((TC + 1)); }
  alive 424242; a=$?
  if reap 424242; then r=0; else r=1; fi
  rm -f "$TREG" 2>/dev/null
  [ "$a" -eq 2 ] && [ "$r" -eq 1 ] && [ "$TC" -eq 0 ]
)
check $? "R17-1: failing liveness tool is a failure not ended; reap refuses (fake)"

# R17-4 fake: remove_root with unset owned root refuses with zero rm calls.
(
  RC=0
  rm() { RC=$((RC + 1)); }
  WORK_REAL=""
  if remove_root "$HOME"; then r=0; else r=1; fi
  [ "$RC" -eq 0 ] && [ "$r" -eq 1 ]
)
check $? "R17-4: remove_root refuses when owned root unset, zero rm (fake)"

# R17-4 fake: absent optional pidfile is skipped, not a failure.
(
  OF="$(mktemp -d)/missing.pid"
  if reap_optional "$OF"; then r=0; else r=1; fi
  [ "$r" -eq 0 ]
)
check $? "R17-4: absent optional pidfile skipped not failed (fake)"

# R17-1 fake: non-Windows registration stores the creation string and the SAME
# live process validates (host-consistent representation).
(
  IS_WIN=no
  TREG="$(mktemp)"; : > "$TREG"; REG="$TREG"
  proc_creation() { echo 'Tue Dec 1 22:00:00 2026'; }
  kill() { case "$1" in -0) return 0 ;; *) return 1 ;; esac; }
  own 777 shell "$(proc_creation 777)"
  if controlled_live 777; then r=0; else r=1; fi
  rm -f "$TREG" 2>/dev/null
  [ "$r" -eq 0 ]
)
check $? "R17-1: non-Windows registration identity validates same live process (fake)"

# R17-1 fake: Windows registration validates, then a CHANGED identity refuses
# with zero terminating signals.
(
  IS_WIN=yes
  TREG="$(mktemp)"; : > "$TREG"; REG="$TREG"
  TC=0
  launcher_winpid() { echo 888; }
  proc_creation() { echo CREATION-A; }
  kill() { case "$1" in -0) return 0 ;; *) TC=$((TC + 1)); return 0 ;; esac; }
  own 777 shell "888|CREATION-A|/tmp/root"
  if controlled_live 777; then r1=0; else r1=1; fi
  proc_creation() { echo CREATION-B; }
  if controlled_live 777; then r2=0; else r2=1; fi
  rm -f "$TREG" 2>/dev/null
  [ "$r1" -eq 0 ] && [ "$r2" -eq 1 ] && [ "$TC" -eq 0 ]
)
check $? "R17-1: Windows registration validates then changed identity refuses, zero signals (fake)"

# R17-1 fake: identity REUSED between TERM and escalation => one TERM, zero
# KILL, reap nonzero, record retained (mirrors supervisor escalation probe).
(
  IS_WIN=no
  TREG="$(mktemp)"; printf '424242 native ORIGINAL\n' > "$TREG"; REG="$TREG"
  TC=0; CREATION=ORIGINAL
  alive() { return 0; }
  kind_of() { echo native; }
  ident_of() { echo ORIGINAL; }
  proc_creation() { echo "$CREATION"; }
  kill() { case "$1" in -0) return 0 ;; -TERM) TC=$((TC + 1)); CREATION=REUSED; return 0 ;; -KILL) TC=$((TC + 100)); return 0 ;; esac; return 0; }
  sleep() { :; }
  if reap 424242; then rc=1; else rc=0; fi
  if [ "$TC" -eq 1 ] && [ "$rc" -eq 0 ] && grep -q '^424242 ' "$TREG" 2>/dev/null; then rm -f "$TREG" 2>/dev/null; exit 0; fi
  rm -f "$TREG" 2>/dev/null; exit 1
)
check $? "R17-1: reused identity before escalation gets TERM only, no KILL, not retired (fake)"

# R17-3 fake: ACTUAL run_launcher with permanently-live runner and REFUSED
# fallback must finish bounded, never wait while live, and return nonzero.
(
  TREG="$(mktemp)"; : > "$TREG"; REG="$TREG"
  RT2="$(mktemp -d)"
  printf '#!/bin/sh\nexit 0\n' > "$RT2/start-businesshub.command"
  SH=sh
  alive() { return 0; }
  controlled_live() { return 1; }
  sleep() { :; }
  WAITED=0
  wait() { WAITED=$((WAITED + 1)); return 1; }
  launcher_winpid() { echo ''; }
  proc_creation() { echo ''; }
  run_launcher "$RT2" "$RT2/run.log" no job-control; rrc=$?
  to="$(cat "$RT2/runner_timeout" 2>/dev/null)"
  rr="$(cat "$RT2/runner_retired" 2>/dev/null)"
  kept=no; grep -q ' job ' "$TREG" 2>/dev/null && kept=yes
  rm -rf "$RT2" 2>/dev/null; rm -f "$TREG" 2>/dev/null
  [ "$rrc" -ne 0 ] && [ "$WAITED" -eq 0 ] && [ "$to" = yes ] && [ "$rr" = no ] && [ "$kept" = yes ]
)
check $? "R17-3: stuck runner + refused fallback finishes bounded, no live wait, nonzero (fake run_launcher)"

# R17-3 fake: same but fallback kill FAILS => still bounded nonzero, no wait.
(
  TREG="$(mktemp)"; : > "$TREG"; REG="$TREG"
  RT2="$(mktemp -d)"
  printf '#!/bin/sh\nexit 0\n' > "$RT2/start-businesshub.command"
  SH=sh
  alive() { return 0; }
  controlled_live() { return 0; }
  sleep() { :; }
  WAITED=0
  wait() { WAITED=$((WAITED + 1)); return 1; }
  kill() { case "$1" in -0) return 0 ;; *) return 1 ;; esac; }
  launcher_winpid() { echo ''; }
  proc_creation() { echo ''; }
  run_launcher "$RT2" "$RT2/run.log" no job-control; rrc=$?
  to="$(cat "$RT2/runner_timeout" 2>/dev/null)"
  rm -rf "$RT2" 2>/dev/null; rm -f "$TREG" 2>/dev/null
  [ "$rrc" -ne 0 ] && [ "$WAITED" -eq 0 ] && [ "$to" = yes ]
)
check $? "R17-3: stuck runner + failed fallback kill finishes bounded nonzero (fake run_launcher)"

# R17-4 fake: ACTUAL run_launcher retirement failure propagates to cleanup and
# whole-suite exit, ownership retained, removal withheld.
(
  TREG="$(mktemp)"; : > "$TREG"; REG="$TREG"
  RT2="$(mktemp -d)"
  printf '#!/bin/sh\nexit 0\n' > "$RT2/start-businesshub.command"
  SH=sh
  alive() { return 1; }
  wait() { return 0; }
  retire() { return 1; }
  sleep() { :; }
  launcher_winpid() { echo ''; }
  proc_creation() { echo ''; }
  run_launcher "$RT2" "$RT2/run.log" no job-control; rrc=$?
  rr="$(cat "$RT2/runner_retired" 2>/dev/null)"
  rs="$(cat "$RT2/runner_stopped" 2>/dev/null)"
  kept=no; grep -q ' job ' "$TREG" 2>/dev/null && kept=yes
  WORK="$RT2"; WORK_REAL="$(cd "$RT2" && pwd -P)"
  RMC=0
  port_free() { return 0; }
  remove_root() { RMC=$((RMC + 1)); return 0; }
  cleanup_test
  c1=$CLEANUP_RC
  s1="$(combine_rc 0 "$c1")"; s2="$(combine_rc 2 "$c1")"
  rm -rf "$RT2" 2>/dev/null; rm -f "$TREG" 2>/dev/null
  [ "$rrc" -ne 0 ] && [ "$rr" = no ] && [ "$rs" = yes ] && [ "$kept" = yes ] && [ "$c1" -eq 1 ] && [ "$RMC" -eq 0 ] && [ "$s1" -eq 1 ] && [ "$s2" -eq 1 ]
)
check $? "R17-4: runner retire failure propagates through cleanup and suite exit (fake run_launcher)"

# R17-4 fake: ACTUAL runner wait-status matrix (0 control + 1/2/127/143) through
# completion, scenario result, cleanup and whole-suite exit wiring. The runner
# job's successful wait status is 0; launcher shutdown 143 lives in launcher.code.
for WST in 0 1 2 127 143; do
  (
    # Isolate the fake's scenario count; the outer suite still retains all FAILs.
    FAIL=0
    TREG="$(mktemp)"; : > "$TREG"; REG="$TREG"
    RT2="$(mktemp -d)"
    printf '#!/bin/sh\nexit 0\n' > "$RT2/start-businesshub.command"
    SH=sh
    alive() { return 1; }
    wait() { return "$WST"; }
    sleep() { :; }
    launcher_winpid() { echo ''; }
    proc_creation() { echo ''; }
    run_launcher "$RT2" "$RT2/run.log" no job-control; rrc=$?
    if [ "$rrc" -ne 0 ]; then FAIL=$((FAIL + 1)); fi
    rs="$(cat "$RT2/runner_stopped" 2>/dev/null)"
    rr="$(cat "$RT2/runner_retired" 2>/dev/null)"
    cw="$(cat "$RT2/runner_completed" 2>/dev/null)"
    WORK="$RT2"; WORK_REAL="$(cd "$RT2" && pwd -P)"
    port_free() { return 0; }
    remove_root() { return 0; }
    cleanup_test
    c1=$CLEANUP_RC
    s1="$(combine_rc "$FAIL" "$c1")"
    rm -rf "$RT2" 2>/dev/null; rm -f "$TREG" 2>/dev/null
    if [ "$WST" -eq 0 ]; then
      [ "$rrc" -eq 0 ] && [ "$cw" = yes ] && [ "$rs" = yes ] && [ "$rr" = yes ] && [ "$s1" -eq 0 ]
    else
      [ "$rrc" -ne 0 ] && [ "$cw" = no ] && [ "$rs" = no ] && [ "$rr" = no ] && [ "$s1" -eq 1 ]
    fi
  )
  check $? "R17-4: runner wait $WST propagates through completion/scenario/cleanup/suite (fake)"
done
# --- fake-only gate: run ownership/cleanup fakes WITHOUT executable scenarios --
if [ -n "${BH_FIX_FAKE_ONLY:-}" ]; then
  echo "== FAKE-ONLY RESULT: pass=$PASS fail=$FAIL"
  trap - EXIT
  cleanup_test
  rc="$(combine_rc "$FAIL" "$CLEANUP_RC")"
  echo "== FAKE-ONLY EXIT: $rc (scenario_fail=$FAIL cleanup_rc=$CLEANUP_RC)"
  exit "$rc"
fi
# --- T10: isolated tool resolution; production loader, no real npm calls ----
# Each control owns its HOME. Absolute tool paths are asserted, not just logs.
tool_case() (
  mode="$1"
  export HOME="$WORK/t10-$mode"
  mkdir -p "$HOME/caller" "$HOME/.volta/bin" "$HOME/.nvm/versions/node/v26.0.0/bin"
  export PATH="$HOME/caller:/usr/bin:/bin"
  . "$LAUNCHER"
  for dir in "$HOME/caller" "$HOME/.volta/bin" "$HOME/.nvm/versions/node/v26.0.0/bin"; do
    printf '#!%s\necho 26.0.0\n' "$SH" > "$dir/node"
    printf '#!%s\necho npm-called >> "%s/npm-called"\n' "$SH" "$HOME" > "$dir/npm"
    chmod +x "$dir/node" "$dir/npm"
  done
  # Either manager would replace the pair if initialization ran.
  mkdir -p "$HOME/.nvm"
  printf 'echo sourced > "%s/nvm-called"\nexport PATH="%s/.nvm/versions/node/v26.0.0/bin:$PATH"\n' "$HOME" "$HOME" > "$HOME/.nvm/nvm.sh"
  printf '#!%s\necho called > "%s/fnm-called"\necho export PATH="%s/.volta/bin:$PATH"\n' "$SH" "$HOME" "$HOME" > "$HOME/caller/fnm"
  chmod +x "$HOME/caller/fnm"
  case "$mode" in
    caller|managers)
      if [ "$mode" = caller ]; then rm "$HOME/.nvm/nvm.sh" "$HOME/caller/fnm"; fi
      load_node_paths
      [ "$(command -v node)" = "$HOME/caller/node" ] &&
      [ "$(command -v npm)" = "$HOME/caller/npm" ] &&
      [ ! -f "$HOME/nvm-called" ] && [ ! -f "$HOME/fnm-called" ] ;;
    old)
      printf '#!%s\necho 22.4.0\n' "$SH" > "$HOME/caller/node"
      load_node_paths
      [ "$(command -v node)" = "$HOME/caller/node" ] && ! node_version_ok &&
      [ ! -f "$HOME/nvm-called" ] && [ ! -f "$HOME/fnm-called" ] && [ ! -f "$HOME/npm-called" ] ;;
    finder)
      # Fixed virtual layout: Intel 22.4 is executable but Homebrew 26 wins.
      # Do not infer compatibility from host binaries or repeat loader logic.
      finder_case old-homebrew ;;
    missing)
      # Synthetic absence also masks host-installed fallback binaries.
      command() { case "$*" in '-v node'|'-v npm'|'-v fnm') return 1 ;; esac; builtin command "$@"; }
      rm "$HOME/.nvm/nvm.sh"
      export HOME="$HOME/empty"
      mkdir -p "$HOME"
      load_node_paths
      [ "$(node_version)" = 0.0.0 ] && ! node_version_ok ;;
    npm-missing)
      rm "$HOME/caller/npm" "$HOME/.volta/bin/npm" "$HOME/.nvm/versions/node/v26.0.0/bin/npm"
      # Mask host npm only; execute main's real version gate and error branch.
      command() { case "$*" in '-v npm') return 1 ;; esac; builtin command "$@"; }
      npm() { echo unexpected-npm > "$HOME/npm-called"; return 99; }
      make_fixture "$HOME/project" no
      SCRIPT_DIR="$HOME/project"
      (main) > "$HOME/main.log" 2>&1 < /dev/null; main_rc=$?
      [ "$main_rc" -ne 0 ] &&
      [ "$(command -v node)" = "$HOME/caller/node" ] &&
      grep -q '未找到 npm，请重新安装包含 npm 的 Node.js。' "$HOME/main.log" &&
      [ ! -f "$HOME/npm-called" ] && [ ! -f "$HOME/project/server/.env" ] &&
      [ ! -f "$HOME/nvm-called" ] && [ ! -f "$HOME/fnm-called" ] ;;
  esac
)
# Split fallback tools must survive an installed NVM with an unsupported default.
finder_split_case() (
  mode="$1"
  export HOME="$WORK/t10-finder-split-$mode" PATH=/usr/bin:/bin
  mkdir -p "$HOME/.nvm"
  . "$LAUNCHER"
  for tool in nvm fnm npm; do : > "$HOME/$tool-called"; done
  command() {
    if [ "$1" = -v ]; then
      case "$2" in
        node|npm)
          local dir IFS=:
          for dir in $PATH; do
            case "$dir/$2" in
              /opt/homebrew/opt/node@22/bin/node)
                [ "$mode" = old-shadow ] || continue
                printf '%s/%s\n' "$dir" "$2"; return 0 ;;
              /usr/local/bin/node|/opt/homebrew/bin/npm|"$HOME/.nvm/versions/node/v22.4.0/bin/node"|"$HOME/.nvm/versions/node/v22.4.0/bin/npm")
                printf '%s/%s\n' "$dir" "$2"; return 0 ;;
            esac
          done
          return 1 ;;
        fnm) [ "$mode" = old-shadow ] && return 1; printf '%s/fnm\n' "$HOME"; return 0 ;;
      esac
    fi
    builtin command "$@"
  }
  node() {
    case "$(command -v node)" in
      /usr/local/bin/node) if [ "$mode" = old-shadow ]; then echo 22.4.0; else echo 26.0.0; fi ;;
      /opt/homebrew/opt/node@22/bin/node) echo 22.15.0 ;;
      "$HOME/.nvm/versions/node/v22.4.0/bin/node") echo 22.4.0 ;;
      *) return 127 ;;
    esac
  }
  npm() { echo called >> "$HOME/npm-called"; return 99; }
  fnm() { echo called >> "$HOME/fnm-called"; }
  cat > "$HOME/.nvm/nvm.sh" <<'EOF'
echo sourced >> "$HOME/nvm-called"
export PATH="$HOME/.nvm/versions/node/v22.4.0/bin:$PATH"
EOF
  if [ "$mode" = old-shadow ]; then rm "$HOME/.nvm/nvm.sh"; fi
  ! command -v node >/dev/null 2>&1 && ! command -v npm >/dev/null 2>&1 || exit 1
  load_node_paths
  resolved_node="$(command -v node)"; resolved_npm="$(command -v npm)"
  node_version_ok; gate_rc=$?
  nvm_calls="$(wc -l < "$HOME/nvm-called")"
  fnm_calls="$(wc -l < "$HOME/fnm-called")"
  npm_calls="$(wc -l < "$HOME/npm-called")"
  expected_node=/usr/local/bin/node
  if [ "$mode" = old-shadow ]; then expected_node=/opt/homebrew/opt/node@22/bin/node; fi
  echo "T10 simulated Finder split $mode: node=$resolved_node npm=$resolved_npm version=$(node_version) gate_rc=$gate_rc nvm_calls=$nvm_calls fnm_calls=$fnm_calls npm_calls=$npm_calls"
  [ "$resolved_node" = "$expected_node" ] &&
  [ "$resolved_npm" = /opt/homebrew/bin/npm ] && [ "$gate_rc" -eq 0 ] &&
  [ "$nvm_calls" -eq 0 ] && [ "$fnm_calls" -eq 0 ] && [ "$npm_calls" -eq 0 ]
)
finder_split_case supported-intel
check $? "T10: split Finder fallbacks keep Intel Node / Homebrew npm before managers (zero calls)"
finder_split_case old-shadow
check $? "T10: split Finder fallbacks skip old Intel Node for Homebrew Node 22.15 / npm (zero calls)"

# Virtual lookup tables exercise Finder paths without touching host directories.
finder_case() (
  mode="$1"
  export HOME="$WORK/t10-finder-$mode" PATH=/usr/bin:/bin
  mkdir -p "$HOME"
  . "$LAUNCHER"
  command() {
    if [ "$1" = -v ]; then
      case "$2" in
        node|npm)
          local dir IFS=:
          for dir in $PATH; do
            case "$dir" in
              /usr/local/bin) case "$mode" in intel|old-fnm|old-nvm|old-homebrew|npm-volta|npm-fnm|npm-nvm) ;; *) continue ;; esac ;;
              /opt/homebrew/opt/node@22/bin) [ "$mode" = apple22 ] || continue ;;
              /opt/homebrew/bin) case "$mode" in apple|old-homebrew) ;; *) continue ;; esac ;;
              "$HOME/.volta/bin") case "$mode" in volta|npm-volta) ;; *) continue ;; esac ;;
              "$HOME/managed/bin") ;;
              *) continue ;;
            esac
            # These layouts expose a supported Intel Node without npm.
            if [ "$dir" = /usr/local/bin ] && [ "$2" = npm ]; then
              case "$mode" in npm-*) continue ;; esac
            fi
            printf '%s/%s\n' "$dir" "$2"
            return 0
          done
          return 1 ;;
        fnm) case "$mode" in old-fnm|npm-fnm|npm-volta) ;; *) return 1 ;; esac; printf '%s/fnm\n' "$HOME"; return 0 ;;
      esac
    fi
    builtin command "$@"
  }
  node() {
    case "$(command -v node)" in
      /usr/local/bin/node) case "$mode" in old-*) echo 22.4.0; return ;; esac ;;
    esac
    echo 26.0.0
  }
  npm() { echo unexpected > "$HOME/npm-called"; return 99; }
  fnm() {
    echo called > "$HOME/fnm-called"
    printf 'export PATH="%s/managed/bin:$PATH"\n' "$HOME"
  }
  if [ "$mode" = old-nvm ] || [ "$mode" = npm-nvm ] || [ "$mode" = npm-volta ]; then
    mkdir -p "$HOME/.nvm"
    printf 'echo sourced > "%s/nvm-called"\nexport PATH="%s/managed/bin:$PATH"\n' "$HOME" "$HOME" > "$HOME/.nvm/nvm.sh"
  fi
  ! command -v node >/dev/null 2>&1 || exit 1
  load_node_paths
  case "$mode" in
    intel) expected=/usr/local/bin ;;
    apple22) expected=/opt/homebrew/opt/node@22/bin ;;
    apple|old-homebrew) expected=/opt/homebrew/bin ;;
    volta|npm-volta) expected="$HOME/.volta/bin" ;;
    old-fnm|old-nvm|npm-fnm|npm-nvm) expected="$HOME/managed/bin" ;;
  esac
  echo "T10 simulated Finder $mode: node=$(command -v node) npm=$(command -v npm) version=$(node_version)"
  [ "$(command -v node)" = "$expected/node" ] &&
  [ "$(command -v npm)" = "$expected/npm" ] && node_version_ok &&
  [ ! -f "$HOME/npm-called" ] || exit 1
  case "$mode" in
    old-fnm|npm-fnm) [ -f "$HOME/fnm-called" ] && [ ! -f "$HOME/nvm-called" ] ;;
    old-nvm|npm-nvm) [ -f "$HOME/nvm-called" ] && [ ! -f "$HOME/fnm-called" ] ;;
    *) [ ! -f "$HOME/fnm-called" ] && [ ! -f "$HOME/nvm-called" ] ;;
  esac
)
for mode in intel apple22 apple volta old-homebrew old-fnm old-nvm npm-volta npm-fnm npm-nvm; do
  finder_case "$mode"
  check $? "T10: simulated Finder $mode exact pair / supported version (isolated HOME)"
done

for mode in caller managers old finder missing npm-missing; do
  tool_case "$mode"
  check $? "T10: $mode exact tool resolution / version gate (isolated HOME)"
done

# A missing shim must fail before even starting the launcher. The inherited
# fallback is harmless but records any accidental invocation (including -v).
(
  rn="$WORK/t10-no-shim"
  make_fixture "$rn" no
  mkdir -p "$rn/fallback"
  printf '#!%s\necho called > "%s/fallback-called"\n' "$SH" "$rn" > "$rn/fallback/npm"
  chmod +x "$rn/fallback/npm"
  PATH="$rn/fallback:$PATH" run_launcher "$rn" "$rn/run.log" no; guard_rc=$?
  [ "$guard_rc" -ne 0 ] && [ "$(cat "$rn/launcher.code")" -eq 126 ] &&
  grep -q 'executable shim npm required' "$rn/run.log" &&
  [ ! -f "$rn/launcher.pid" ] && [ ! -f "$rn/fallback-called" ] &&
  [ ! -f "$rn/npm.log" ] && [ ! -f "$rn/srv.pid" ] && [ ! -f "$rn/app.pid" ]
)
check $? "T10: missing shim refuses before launcher or fallback npm executes"

# --- scenario A: ports occupied by foreign (fixture-owned) sentinels ---------
RA="$WORK/a"
make_fixture "$RA" no
make_shims "$RA/.shims"
start_sentinel 4180 "$RA/pid4180"
start_sentinel 4173 "$RA/pid4173"
S1="$(cat "$RA/pid4180" 2>/dev/null || echo '')"
S2="$(cat "$RA/pid4173" 2>/dev/null || echo '')"
run_launcher "$RA" "$RA/run.log" no || bad "A: runner control flow failed (timeout/retire/missing exit)"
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

# O1: synchronous main proves refusal before config, install, or services.
o1_refusal() (
  export PATH="$O1/.shims:$PATH" HOME="$O1/.home"
  export BH_FIX_NPMLOG="$O1/npm.log" BH_FIX_NODEARGV="$O1/node.argv"
  export BH_FIX_PID4180="$O1/pid4180" BH_FIX_PID4173="$O1/pid4173"
  export BH_FIX_LSOF_CALLS="$O1/lsof.calls"
  mkdir -p "$HOME"
  "$SH" -c '
    . "$1"
    SCRIPT_DIR="$(cd "$(dirname "$1")" && pwd)"
    case "$BH_FIX_LSOF_MODE" in
      capture-stdout|capture-stderr)
        set -C
        mktemp() {
          local capture
          capture="$(command mktemp "$@")" || return 1
          case "$BH_FIX_LSOF_MODE" in
            capture-stdout) : > "$capture/pids" ;;
            capture-stderr) : > "$capture/errors" ;;
          esac
          printf "%s\n" "$capture"
        } ;;
    esac
    if [ "$BH_FIX_LSOF_MODE" = missing ]; then
      command() {
        if [ "$1" = -v ] && [ "$2" = lsof ]; then return 1; fi
        builtin command "$@"
      }
    fi
    if [ "${BH_FIX_INTERNAL:-no}" = yes ]; then port_in_use 4180; else main; fi
  ' _ "$O1/start-businesshub.command" > "$O1/${BH_FIX_INTERNAL:-run}.log" 2>&1 < /dev/null
)
o1_fixture() {
  # Refusal cases leave the same pristine fixture reusable; keep paths short.
  O1="$WORK/o"
  rm -f "$O1/lsof.calls" "$O1/pid4180" "$O1/pid4173"
  [ ! -f "$O1/start-businesshub.command" ] || return 0
  make_fixture "$O1" example
  make_shims "$O1/.shims"
  printf '#!/bin/sh\nexec "%s" "$@"\n' "$REAL_NODE" > "$O1/.shims/node"
  chmod +x "$O1/.shims/node"
  remove_root "$O1/app/node_modules" || bad "O1: remove fixture app dependencies"
}
o1_assert_refusal() {
  label="$1"; expected="$2"; code="$3"
  [ "$code" -eq 1 ]; check $? "O1 $label: exit=1"
  grep -q "$expected" "$O1/run.log"; check $? "O1 $label: clear refusal message"
  [ ! -e "$O1/server/.env" ]; check $? "O1 $label: no config initialization"
  [ ! -e "$O1/server/node_modules" ] && [ ! -e "$O1/app/node_modules" ] && [ ! -e "$O1/npm.log" ]
  check $? "O1 $label: no install or dependency directories"
  ! grep -Eq '已成功启动|正在编译并启动|正在启动前端' "$O1/run.log"
  check $? "O1 $label: no services or success banner"
  if [ -n "${BH_FIX_ARTIFACTS:-}" ]; then
    mkdir -p "$BH_FIX_ARTIFACTS"
    cp "$O1/run.log" "$BH_FIX_ARTIFACTS/o1-$label-run.log"
  fi
}
# Keep byte/open regressions ahead of the slower real-listener matrix.
for O1_MODE in capture-stdout capture-stderr nul multiple; do
  o1_fixture "$O1_MODE"
  BH_FIX_LSOF_MODE="$O1_MODE" BH_FIX_INTERNAL=yes o1_refusal; O1_CODE=$?
  O1_EXPECTED=2; O1_MESSAGE='探测失败'
  if [ "$O1_MODE" = multiple ]; then O1_EXPECTED=0; O1_MESSAGE='占用'; fi
  [ "$O1_CODE" -eq "$O1_EXPECTED" ]; check $? "O1 $O1_MODE: internal result=$O1_EXPECTED"
  BH_FIX_LSOF_MODE="$O1_MODE" o1_refusal; O1_CODE=$?
  o1_assert_refusal "$O1_MODE" "$O1_MESSAGE" "$O1_CODE"
  case "$O1_MODE" in
    capture-*) [ ! -e "$O1/lsof.calls" ]; check $? "O1 $O1_MODE: lsof never called" ;;
  esac
done
for O1_PORT in 4180 4173; do
  for O1_ADDRESS in ipv4-wildcard ipv6-wildcard ipv4-loopback ipv6-only-wildcard; do
    case "$O1_ADDRESS" in
      ipv4-wildcard) O1_HOST=0.0.0.0; O1_ONLY=false ;;
      ipv4-loopback) O1_HOST=127.0.0.1; O1_ONLY=false ;;
      ipv6-wildcard) O1_HOST=::; O1_ONLY=false ;;
      ipv6-only-wildcard) O1_HOST=::; O1_ONLY=true ;;
    esac
    o1_fixture "$O1_PORT-$O1_ADDRESS"
    start_sentinel "$O1_PORT" "$O1/pid$O1_PORT" "$O1_HOST" "$O1_ONLY"
    O1_PID="$(cat "$O1/pid$O1_PORT" 2>/dev/null)"
    BH_FIX_LSOF_MODE=normal o1_refusal; O1_CODE=$?
    o1_assert_refusal "$O1_PORT $O1_ADDRESS" '占用' "$O1_CODE"
    controlled_live "$O1_PID"; check $? "O1 $O1_PORT $O1_ADDRESS: original occupant identity alive"
    reap_pidfile "$O1/pid$O1_PORT" || bad "O1 $O1_PORT $O1_ADDRESS: owned sentinel cleanup"
  done
done
for O1_MODE in missing diagnostic diagnostic-pid whitespace-diagnostic malformed mixed blank-row zero empty-success unexpected-status output-no-match; do
  o1_fixture "$O1_MODE"
  BH_FIX_LSOF_MODE="$O1_MODE" o1_refusal; O1_CODE=$?
  o1_assert_refusal "$O1_MODE" '探测失败' "$O1_CODE"
done

# --- scenario B: free ports, no-space path, config present -------------------
RB="$WORK/b"
make_fixture "$RB" yes
make_shims "$RB/.shims"
run_launcher "$RB" "$RB/run.log" no || bad "B: runner control flow failed (timeout/retire/missing exit)"
if grep -q 'ci --ignore-scripts --no-audit' "$RB/npm.log" 2>/dev/null && ! grep -q '^NPMARGV: install' "$RB/npm.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "B: dependencies installed with npm ci lockfile flags (not npm install)"
for svc in srv app child; do
  if [ "$(cat "$RB/started_$svc" 2>/dev/null)" = yes ]; then rc=0; else rc=1; fi
  check $rc "B: synthetic $svc really started (pid file present, owned, alive)"
done
if launcher_success "$RB"; then rc=0; else rc=1; fi
check $rc "B: expected graceful exit + sent signal + job stopped + own trees cleaned before fallback"
if grep -q 'ENVLOAD=loaded-ok' "$RB/run.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "B: server/.env loaded at runtime by node (--env-file), value visible to server"
if grep -q '^NODEARGV: --env-file=.*|dist/index.js$' "$RB/node.argv" 2>/dev/null && [ "$(grep -c -- '--env-file=' "$RB/node.argv" 2>/dev/null)" -eq 1 ]; then rc=0; else rc=1; fi
check $rc "B: recorded Node argv has exactly one quoted --env-file argument"
if [ ! -f "$RB/pwned" ]; then rc=0; else rc=1; fi
check $rc "B: .env values never executed by shell (no sourcing side effect)"
if port_free 4180 && port_free 4173; then rc=0; else rc=1; fi
check $rc "B: ports released after launcher shutdown"
for svc in srv app child; do reap_optional "$RB/$svc.pid"; done

# --- scenario C: space path, config present ----------------------------------
RC="$WORK/c space/fixture root"
make_fixture "$RC" yes
make_shims "$RC/.shims"
run_launcher "$RC" "$RC/run.log" no || bad "C: runner control flow failed (timeout/retire/missing exit)"
if [ "$(cat "$RC/started_srv" 2>/dev/null)" = yes ]; then rc=0; else rc=1; fi
check $rc "C: space-path root starts server (env-file argument not split)"
if grep -q 'ENVLOAD=loaded-ok' "$RC/run.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "C: space-path .env loaded as ONE --env-file argument"
if grep -q 'c space/fixture root/server/.env|dist/index.js' "$RC/node.argv" 2>/dev/null && [ "$(grep -c -- '--env-file=' "$RC/node.argv" 2>/dev/null)" -eq 1 ]; then rc=0; else rc=1; fi
check $rc "C: space-path env-file is a single intact argument in recorded argv"
if launcher_success "$RC"; then rc=0; else rc=1; fi
check $rc "C: space-path expected exit + sent signal + job stopped + own trees cleaned before fallback"
for svc in srv app child; do reap_optional "$RC/$svc.pid"; done

# --- scenario D: no-space path, truly absent config (R17-2) ------------------
RD="$WORK/d"
make_fixture "$RD" no
make_shims "$RD/.shims"
run_launcher "$RD" "$RD/run.log" no || bad "D: runner control flow failed (timeout/retire/missing exit)"
if [ "$(cat "$RD/started_srv" 2>/dev/null)" = yes ]; then rc=0; else rc=1; fi
check $rc "D: plain path without .env still starts server"
if grep -q 'ENVLOAD=missing' "$RD/run.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "D: no .env means no --env-file argument and no crash"
if [ ! -f "$RD/server/.env" ] && [ ! -f "$RD/server/.env.example" ]; then rc=0; else rc=1; fi
check $rc "D: neither .env nor .env.example exists (truly absent config)"
if grep -q '^NODEARGV: dist/index.js$' "$RD/node.argv" 2>/dev/null && ! grep -q -- '--env-file' "$RD/node.argv" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "D: recorded Node argv is only dist/index.js (no env-file, no config created)"
if launcher_success "$RD"; then rc=0; else rc=1; fi
check $rc "D: plain-path no-config expected exit + sent signal + job stopped + cleaned before fallback"
for svc in srv app child; do reap_optional "$RD/$svc.pid"; done

# --- scenario E: space path, truly absent config (R17-2) ---------------------
RE="$WORK/e space/fixture root"
make_fixture "$RE" no
make_shims "$RE/.shims"
run_launcher "$RE" "$RE/run.log" no || bad "E: runner control flow failed (timeout/retire/missing exit)"
if [ "$(cat "$RE/started_srv" 2>/dev/null)" = yes ]; then rc=0; else rc=1; fi
check $rc "E: space-path root without .env still starts server"
if grep -q 'ENVLOAD=missing' "$RE/run.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "E: space-path no .env means no --env-file argument and no crash"
if [ ! -f "$RE/server/.env" ] && [ ! -f "$RE/server/.env.example" ]; then rc=0; else rc=1; fi
check $rc "E: space-path neither .env nor .env.example exists (truly absent config)"
if grep -q '^NODEARGV: dist/index.js$' "$RE/node.argv" 2>/dev/null && ! grep -q -- '--env-file' "$RE/node.argv" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "E: space-path recorded Node argv is only dist/index.js (no env-file)"
if launcher_success "$RE"; then rc=0; else rc=1; fi
check $rc "E: space-path no-config expected exit + sent signal + job stopped + cleaned before fallback"
for svc in srv app child; do reap_optional "$RE/$svc.pid"; done

# --- scenario I: initialization from .env.example only (R17-2 separate) ------
RI="$WORK/i"
make_fixture "$RI" example
make_shims "$RI/.shims"
run_launcher "$RI" "$RI/run.log" no || bad "I: runner control flow failed (timeout/retire/missing exit)"
if [ -f "$RI/server/.env" ] && grep -q 'BH_FIX_MARKER=from-example' "$RI/server/.env" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "I: launcher initialized server/.env from .env.example"
if grep -q 'ENVLOAD=from-example' "$RI/run.log" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "I: initialized config loaded at runtime by node (--env-file)"
if grep -q '^NODEARGV: --env-file=.*|dist/index.js$' "$RI/node.argv" 2>/dev/null; then rc=0; else rc=1; fi
check $rc "I: initialized config passed as one --env-file argument"
if launcher_success "$RI"; then rc=0; else rc=1; fi
check $rc "I: initialization expected exit + sent signal + job stopped + cleaned before fallback"
for svc in srv app child; do reap_optional "$RI/$svc.pid"; done

# --- scenario F: locked-install failure propagates ---------------------------
RF="$WORK/f"
make_fixture "$RF" yes
make_shims "$RF/.shims"
BH_FIX_NPM_EXIT=7 run_launcher "$RF" "$RF/run.log" no || bad "F: runner control flow failed (timeout/retire/missing exit)"
if [ "$(cat "$RF/launcher.code" 2>/dev/null || echo 0)" -eq 7 ]; then rc=0; else rc=1; fi
check $rc "F: npm ci exit 7 propagates as launcher exit 7"
if [ "$(cat "$RF/started_srv" 2>/dev/null)" = no ]; then rc=0; else rc=1; fi
check $rc "F: no service started after locked-install failure"
for svc in srv app child; do reap_optional "$RF/$svc.pid"; done

# --- scenario G: Node 22.4 must be rejected (>=22.5 gate) --------------------
RG="$WORK/g"
make_fixture "$RG" yes
make_shims "$RG/.shims"
run_launcher "$RG" "$RG/run.log" yes || bad "G: runner control flow failed (timeout/retire/missing exit)"
if grep -q '22.5' "$RG/run.log" 2>/dev/null && [ "$(cat "$RG/launcher.code" 2>/dev/null || echo 0)" -ne 0 ]; then rc=0; else rc=1; fi
check $rc "G: Node 22.4 rejected with >=22.5 message and nonzero exit"
if [ -f "$RG/npm.log" ]; then rc=1; else rc=0; fi
check $rc "G: no install attempted when Node gate fails"
for svc in srv app child; do reap_optional "$RG/$svc.pid"; done

# --- scenario H: unrelated fixture sentinel survives own-tree cleanup --------
RH="$WORK/h"
make_fixture "$RH" yes
make_shims "$RH/.shims"
start_sentinel 4199 "$RH/pid4199"
S3="$(cat "$RH/pid4199" 2>/dev/null || echo '')"
run_launcher "$RH" "$RH/run.log" no || bad "H: runner control flow failed (timeout/retire/missing exit)"
if launcher_success "$RH"; then rc=0; else rc=1; fi
check $rc "H: launcher stopped its own trees with expected exit before fallback"
if alive "$S3"; then rc=0; else rc=1; fi
check $rc "H: unrelated fixture-owned sentinel on 4199 survives shutdown"
if port_free 4180 && port_free 4173; then rc=0; else rc=1; fi
check $rc "H: owned ports released while unrelated sentinel keeps listening"
reap_pidfile "$RH/pid4199" || bad "H: sentinel 4199 pidfile invalid"

# O2: explicit HUP cleans real running services and preserves the sentinel.
RJ="$WORK/hup"
make_fixture "$RJ" no
make_shims "$RJ/.shims"
start_sentinel 4199 "$RJ/pid4199"
O2_SENTINEL="$(cat "$RJ/pid4199")"
BH_FIX_SIGNAL=HUP run_launcher "$RJ" "$RJ/run.log" no || bad "O2 HUP: runner control flow"
EXPECTED_SHUTDOWN_CODE=129
launcher_success "$RJ"; check $? "O2 HUP: own services and descendant cleaned, actual exit 129"
EXPECTED_SHUTDOWN_CODE=143
controlled_live "$O2_SENTINEL"; check $? "O2 HUP: unrelated 4199 sentinel identity survives"
port_free 4173 && port_free 4180; check $? "O2 HUP: 4173 and 4180 freed"
reap_pidfile "$RJ/pid4199" || bad "O2 HUP: owned sentinel cleanup"

# Preserve per-scenario logs for evidence when asked (never inside the repo).
if [ -n "${BH_FIX_ARTIFACTS:-}" ]; then
  mkdir -p "$BH_FIX_ARTIFACTS"
  find "$WORK" -type f \( -name 'run.log' -o -name 'npm.log' -o -name 'node.argv' -o -name 'launcher.code' -o -name 'launcher.signal' -o -name 'forced' -o -name 'runner_stopped' -o -name 'started_*' -o -name 'cleaned_by_launcher' -o -name 'srv.pid' -o -name 'app.pid' -o -name 'child.pid' -o -name 'owned.pids' \) | while read -r f; do
    rel="${f#"$WORK"/}"
    cp "$f" "$BH_FIX_ARTIFACTS/$(printf '%s' "$rel" | tr '/ ' '__')"
  done
fi
echo "== RESULT: pass=$PASS fail=$FAIL"
# R17-4: explicit cleanup with propagated failure; preserve scenario failures.
trap - EXIT
cleanup_test
rc="$(combine_rc "$FAIL" "$CLEANUP_RC")"
echo "== EXIT: $rc (scenario_fail=$FAIL cleanup_rc=$CLEANUP_RC)"
exit "$rc"
