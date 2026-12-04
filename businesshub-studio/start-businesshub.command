#!/usr/bin/env bash
# BusinessHub Studio v0.3.0 — macOS 双击一键启动脚本
# 用法：解压 businesshub-studio-fullstack.zip 后，直接双击文件夹内的 start-businesshub.command 即可启动。

set -u -o pipefail

pause_on_exit() {
  echo ""
  read -r -p "按回车键关闭此窗口..." _ || true
}

fail() {
  echo "❌ $1"
  pause_on_exit
  exit "${2:-1}"
}

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# 1. 自动定位项目根目录（支持放在项目内、项目同级目录、成果/下载/桌面目录）
find_root() {
  local candidate
  for candidate in \
    "$SCRIPT_DIR" \
    "$SCRIPT_DIR/businesshub-studio" \
    "$HOME/成果/businesshub-studio" \
    "$HOME/Downloads/businesshub-studio" \
    "$HOME/Desktop/businesshub-studio"; do
    if [ -f "$candidate/app/package.json" ] && [ -f "$candidate/server/package.json" ]; then
      echo "$candidate"
      return 0
    fi
  done
  return 1
}

# 2. 加载 macOS 常见 Node.js 路径（Intel /usr/local/bin、Apple Silicon /opt/homebrew/bin、Volta、NVM、fnm）
load_node_paths() {
  # Preserve an explicit Node, including an unsupported version, for the gate.
  if command -v node >/dev/null 2>&1; then return 0; fi

  local fallback caller_path="$PATH"
  for fallback in /usr/local/bin /opt/homebrew/opt/node@22/bin /opt/homebrew/bin "$HOME/.volta/bin"; do
    if (export PATH="$PATH:$fallback"; node_version_ok && command -v npm >/dev/null 2>&1); then
      export PATH="$PATH:$fallback"
      return 0
    fi
  done
  export PATH="$PATH:/usr/local/bin:/opt/homebrew/opt/node@22/bin:/opt/homebrew/bin:$HOME/.volta/bin"
  # A supported fallback Node may need npm from a different fallback directory.
  for fallback in /usr/local/bin /opt/homebrew/opt/node@22/bin /opt/homebrew/bin "$HOME/.volta/bin"; do
    if (export PATH="$caller_path:$fallback:$PATH"; node_version_ok && command -v npm >/dev/null 2>&1); then
      export PATH="$caller_path:$fallback:$PATH"
      return 0
    fi
  done

  if [ -s "$HOME/.nvm/nvm.sh" ]; then
    # shellcheck disable=SC1090
    . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1 || true
  fi

  if ! (node_version_ok && command -v npm >/dev/null 2>&1) && command -v fnm >/dev/null 2>&1; then
    eval "$(fnm env 2>/dev/null)" || true
  fi

  if ! (node_version_ok && command -v npm >/dev/null 2>&1) && [ -d "$HOME/.nvm/versions/node" ]; then
    local latest
    latest="$(find "$HOME/.nvm/versions/node" -maxdepth 1 -type d -name 'v2[2-9]*' | sort -V | tail -n 1)"
    if [ -n "$latest" ] && [ -x "$latest/bin/node" ]; then
      export PATH="$latest/bin:$PATH"
    fi
  fi
}

node_version() {
  if command -v node >/dev/null 2>&1; then
    node -p "process.versions.node" 2>/dev/null || echo "0.0.0"
  else
    echo "0.0.0"
  fi
}

# 与 Windows 启动器一致：Node >= 22.5.0
node_version_ok() {
  local v major minor
  v="$(node_version)"
  major="${v%%.*}"
  minor="${v#*.}"
  minor="${minor%%.*}"
  case "$major" in ''|*[!0-9]*) return 1 ;; esac
  case "$minor" in ''|*[!0-9]*) minor=0 ;; esac
  if [ "$major" -gt 22 ]; then return 0; fi
  if [ "$major" -eq 22 ] && [ "$minor" -ge 5 ]; then return 0; fi
  return 1
}

# 3. 首次运行自动初始化环境变量（与 Windows 启动器一致）
init_env_file() {
  local root="$1"
  if [ ! -f "$root/server/.env" ] && [ -f "$root/server/.env.example" ]; then
    cp "$root/server/.env.example" "$root/server/.env"
    echo "✅ 已初始化 server/.env（如需配置 OpenAI / Anthropic / Gemini / Shopify 密钥可编辑该文件）"
  fi
}

# 按锁文件安装依赖（npm ci，与 Windows 启动器一致）；失败码原样向上传递
install_deps() {
  local root="$1"
  echo "🟢 npm 版本: $(npm -v)"
  echo "📦 正在按锁文件安装后端服务依赖 (server)..."
  (cd "$root/server" && npm ci --ignore-scripts --no-audit) || return $?
  echo "📦 正在按锁文件安装前端页面依赖 (app)..."
  (cd "$root/app" && npm ci --ignore-scripts --no-audit) || return $?
}

# 查询所有地址和协议族的监听者；只有明确的无匹配结果才视为空闲。
# 返回 0=占用，1=空闲，2=探测失败；绝不向查询到的 PID 发送信号。
port_in_use() {
  local port="$1" probe status result=2 pid
  command -v lsof >/dev/null 2>&1 || return 2
  probe="$(mktemp -d)" || return 2
  # Only the command body can replace 2, after both captures opened successfully.
  status=2
  {
    lsof -nP -iTCP:"$port" -sTCP:LISTEN -t >&3 2>&4
    status=$?
  } 2>/dev/null 3> "$probe/pids" 4> "$probe/errors"
  if [ ! -s "$probe/errors" ]; then
    if [ "$status" -eq 1 ] && [ ! -s "$probe/pids" ]; then
      result=1
    elif [ "$status" -eq 0 ] && [ -s "$probe/pids" ] &&
         LC_ALL=C tr -d '0-9\n' < "$probe/pids" > "$probe/invalid" && [ ! -s "$probe/invalid" ]; then
      result=0
      while IFS= read -r pid || [ -n "$pid" ]; do
        case "$pid" in ''|*[!0-9]*) result=2; break ;; esac
        case "$pid" in *[1-9]*) ;; *) result=2; break ;; esac
      done < "$probe/pids"
    fi
  fi
  rm -f "$probe/pids" "$probe/errors" "$probe/invalid" && rmdir "$probe" || return 2
  return "$result"
}

# 端口被无关进程占用时明确报错退出，绝不 kill 无关进程
require_ports_free() {
  local port status
  for port in 4180 4173; do
    port_in_use "$port"; status=$?
    case "$status" in
      0)
        echo "❌ 端口 $port 已被其他进程占用。本启动器不会终止无关进程；请先自行停止占用该端口的程序后重试。"
        return 1 ;;
      1) ;;
      *)
        echo "❌ 端口 $port 探测失败，无法确认端口空闲。请检查 lsof 后重试。"
        return 1 ;;
    esac
  done
  return 0
}

BH_OWN_PIDS=""
BH_REGISTERING=0
BH_EXIT_STATUS=""
BH_INTERRUPTED_SPAWN=""
BH_TRANSIENT_REGISTERING=0
BH_TRANSIENT_PID=""
BH_TRANSIENT_OWNER=""
BH_TRANSIENT_KIND=""
BH_TRANSIENT_BIRTH=""
BH_TRANSIENT_FOREIGN=0
BH_TRANSIENT_CLEANUP_FAILED=0

request_exit() {
  BH_EXIT_STATUS="${BH_EXIT_STATUS:-$1}"
  # Defer during registration without making a not-yet-spawned child ignore TERM.
  if [ "$BH_REGISTERING" -eq 0 ] && [ "$BH_TRANSIENT_REGISTERING" -eq 0 ]; then
    trap '' INT TERM HUP
    exit "$BH_EXIT_STATUS"
  fi
}

finish_registration() {
  # $! was captured by the parent; an interrupted jobs substitution cannot lose it.
  # Every later signal still requires live job-table ownership.
  BH_OWN_PIDS="$BH_OWN_PIDS $1"
  BH_INTERRUPTED_SPAWN="$1"
  BH_REGISTERING=0
  [ -z "$BH_EXIT_STATUS" ] || request_exit "$BH_EXIT_STATUS"
  BH_INTERRUPTED_SPAWN=""
}

# Bash's live job table retains ownership; a recycled numeric PID is not a job.
own_job_running() {
  local pid running
  running="$(jobs -pr)" || return 1
  for pid in $running; do
    [ "$pid" = "$1" ] && return 0
  done
  return 1
}

remember_pid() {
  job_active "$1" || return 0
  BH_OWN_PIDS="$BH_OWN_PIDS $1"
}

job_active() {
  local pid running stopped
  case "$1" in ''|*[!0-9]*) return 1 ;; esac
  [ "$1" -gt 1 ] || return 1
  running="$(jobs -pr)" || return 1
  stopped="$(jobs -ps)" || return 1
  for pid in $running $stopped; do
    [ "$pid" = "$1" ] && return 0
  done
  return 1
}

own_job_active() {
  local pid
  for pid in $BH_OWN_PIDS ${BH_CLEANUP_PIDS:-}; do
    if [ "$pid" = "$1" ]; then job_active "$1"; return $?; fi
  done
  return 1
}

# Recheck the ancestry as well as the root job before each fallback signal.
own_descendant() {
  local root="$1" target="$2" kid children
  children="$(pgrep -P "$root" 2>/dev/null)" || return 1
  for kid in $children; do
    [ "$kid" = "$target" ] && return 0
    own_descendant "$kid" "$target" && return 0
  done
  return 1
}

signal_own_descendants() {
  local root="$1" parent="$2" kid children signal
  own_job_active "$root" || return 0
  children="$(pgrep -P "$parent" 2>/dev/null)" || return 0
  for kid in $children; do
    signal_own_descendants "$root" "$kid"
    # Resume a stopped descendant before terminating its ownership ancestor.
    for signal in TERM CONT; do
      own_job_active "$root" && own_descendant "$root" "$kid" || break
      kill "-$signal" "$kid" 2>/dev/null || true
    done
  done
}

# 只清理本启动器自己启动的进程组（含其子进程），不触碰任何其他进程
kill_own_tree() {
  local pid="$1" signal
  # TERM stays pending on a stopped group until CONT lets it terminate.
  # Job queries and signals are not atomic; PID/PGID reuse remains a race.
  own_job_active "$pid" || return 0
  # Descendants can have their own groups; finish TERM/CONT while the root lives.
  if command -v pgrep >/dev/null 2>&1; then
    signal_own_descendants "$pid" "$pid"
  fi
  for signal in TERM CONT; do
    own_job_active "$pid" || return 0
    if ! kill "-$signal" -- "-$pid" 2>/dev/null; then
      # 兜底：仅递归收割自己的后代进程（pgrep -P 只列亲生子），绝不枚举无关进程
      own_job_active "$pid" || return 0
      kill "-$signal" "$pid" 2>/dev/null || true
    fi
  done
}

readiness_failure() {
  printf '❌ readiness: phase=%s helper=%s pid=%s reason=%s\n' "$1" "$2" "$3" "$4" >&2
}

readiness_abort() {
  readiness_failure "$@"
  exit 1
}

readiness_pid() {
  [[ "$1" =~ ^[1-9][0-9]*$ && "$1" != 1 ]]
}

# Set the caller's process fields. Return 1 for absence and 2 for an unusable snapshot.
readiness_process() {
  local pid="$BH_TRANSIENT_PID" snapshot row entry seen=$'\n' owner_seen=0 found=0
  local observed_pid ppid pgid state birth extra
  local state_pattern='^[RIDSTUWZ][A-Za-z+<>-]*$'
  case "$OSTYPE" in
    msys*|cygwin*)
      local stat_path="/proc/$pid/stat"
      if snapshot="$(LC_ALL=C /bin/cat -- "$stat_path" 2>&1)"; then
        [[ "$snapshot" == "$pid ("*") "* && "$snapshot" != *$'\n'* ]] || return 2
        read -r proc_state proc_parent proc_group extra <<< "${snapshot##*) }"
        [[ "$proc_state" =~ ^[RSDTtZXWI]$ && "$proc_parent" =~ ^[0-9]+$ &&
           "$proc_group" =~ ^[0-9]+$ && -n "$extra" ]] || return 2
        return 0
      else
        # Only a missing stat can proceed to checked process enumeration.
        [ "$?" -eq 1 ] && [[ "$snapshot" == "/bin/cat: $stat_path: No such file or directory" ]] || return 2
      fi
      snapshot="$(LC_ALL=C /bin/ls -1 /proc 2>&1)" || return 2
      while IFS= read -r entry; do
        [[ "$entry" =~ ^[A-Za-z0-9_-]+$ && "$seen" != *$'\n'"$entry"$'\n'* ]] || return 2
        seen="$seen$entry"$'\n'
        [[ "$entry" != "$pid" ]] || return 2
        [[ "$entry" != "$BH_TRANSIENT_OWNER" ]] || owner_seen=1
      done <<< "$snapshot"
      [ "$owner_seen" -eq 1 ] || return 2
      return 1
      ;;
    darwin*)
      snapshot="$(LC_ALL=C /bin/ps -ax -o pid= -o ppid= -o pgid= -o state= -o lstart= 2>&1)" || return 2
      while IFS= read -r row; do
        read -r observed_pid ppid pgid state birth <<< "$row"
        [[ "$observed_pid" =~ ^[1-9][0-9]*$ && "$ppid" =~ ^[0-9]+$ && "$pgid" =~ ^[0-9]+$ &&
           "$state" =~ $state_pattern &&
           "$birth" =~ ^[A-Za-z]{3}[[:space:]]+[A-Za-z]{3}[[:space:]]+[0-9]{1,2}[[:space:]]+[0-9]{2}:[0-9]{2}:[0-9]{2}[[:space:]]+[0-9]{4}$ &&
           "$seen" != *$'\n'"$observed_pid"$'\n'* ]] || return 2
        seen="$seen$observed_pid"$'\n'
        [[ "$observed_pid" != "$BH_TRANSIENT_OWNER" ]] || owner_seen=1
        if [[ "$observed_pid" == "$pid" ]]; then
          found=1
          proc_state="${state:0:1}" proc_parent="$ppid" proc_group="$pgid" proc_birth="$birth"
        fi
      done <<< "$snapshot"
      [ "$owner_seen" -eq 1 ] || return 2
      [ "$found" -eq 1 ] || return 1
      ;;
    *) return 2 ;;
  esac
}

# A successful empty job listing is distinct from a failed or malformed listing.
readiness_job_contains() {
  local listing="$1" entry seen=$'\n' found=1
  [ -n "$listing" ] || return 1
  while IFS= read -r entry; do
    readiness_pid "$entry" && [[ "$seen" != *$'\n'"$entry"$'\n'* ]] || return 2
    seen="$seen$entry"$'\n'
    [[ "$entry" != "$BH_TRANSIENT_PID" ]] || found=0
  done <<< "$listing"
  return "$found"
}

# 0=absent, 1=owned running, 2=owned stopped, 3=unknown, 4=snapshots disagree.
readiness_observe() {
  local pid="$BH_TRANSIENT_PID" running stopped running_status stopped_status process_status
  local proc_state="" proc_parent="" proc_group="" proc_birth=""
  running="$(builtin jobs -pr 2>&1)" || return 3
  stopped="$(builtin jobs -ps 2>&1)" || return 3
  readiness_job_contains "$running"; running_status=$?
  readiness_job_contains "$stopped"; stopped_status=$?
  [[ "$running_status" -lt 2 && "$stopped_status" -lt 2 ]] || return 3

  readiness_process
  process_status=$?
  case "$process_status" in
    1) [[ "$running_status:$stopped_status" == 1:1 ]] && return 0; return 4 ;;
    2) return 3 ;;
  esac
  if [[ "$proc_parent" != "$BH_TRANSIENT_OWNER" || "$proc_group" != "$pid" ||
        ( -n "$BH_TRANSIENT_BIRTH" && "$proc_birth" != "$BH_TRANSIENT_BIRTH" ) ]]; then
    BH_TRANSIENT_FOREIGN=1
  fi
  [ "$BH_TRANSIENT_FOREIGN" -eq 0 ] || return 3
  BH_TRANSIENT_BIRTH="$proc_birth"
  case "$proc_state:$running_status:$stopped_status" in
    [Tt]:1:0) return 2 ;;
    [TtZX]:*) return 4 ;;
    *:0:1) return 1 ;;
    *) return 4 ;;
  esac
}

readiness_retire() {
  BH_TRANSIENT_PID="" BH_TRANSIENT_OWNER="" BH_TRANSIENT_KIND="" BH_TRANSIENT_BIRTH=""
  BH_TRANSIENT_FOREIGN=0 BH_TRANSIENT_CLEANUP_FAILED=0
}

run_readiness_helper() {
  local kind="$1" owner_pid old_pid pid launch_status state status service
  shift
  if [[ "$-" != *m* || "$BH_REGISTERING" != 0 || "$BH_TRANSIENT_REGISTERING" != 0 ||
        -n "$BH_TRANSIENT_PID" ]]; then
    readiness_abort registration "$kind" "${BH_TRANSIENT_PID:-unknown}" 'invalid registration state'
  fi
  owner_pid="$(exec /bin/sh -c 'printf "%s\n" "$PPID"')" && readiness_pid "$owner_pid" ||
    readiness_abort registration "$kind" unknown 'executing shell PID unavailable'

  BH_TRANSIENT_REGISTERING=1
  if [ -n "$BH_EXIT_STATUS" ]; then
    BH_TRANSIENT_REGISTERING=0
    request_exit "$BH_EXIT_STATUS"
  fi
  old_pid="${!:-}"
  "$@" </dev/null >/dev/null 2>&1 &
  launch_status=$? pid="${!:-}"
  if [[ "$pid" != "$old_pid" && "$pid" =~ ^[1-9][0-9]*$ && "$pid" != 1 ]]; then
    for service in $BH_OWN_PIDS; do
      [ "$service" != "$pid" ] || break
    done
    if [[ "${service:-}" != "$pid" ]]; then
      BH_TRANSIENT_PID="$pid" BH_TRANSIENT_OWNER="$owner_pid" BH_TRANSIENT_KIND="$kind"
    fi
  fi
  BH_TRANSIENT_REGISTERING=0
  [ -z "$BH_EXIT_STATUS" ] || request_exit "$BH_EXIT_STATUS"
  if [[ "$launch_status" != 0 || -z "$BH_TRANSIENT_PID" ]]; then
    readiness_abort launch "$kind" "${pid:-unknown}" 'launch failed or fresh child PID unavailable'
  fi

  readiness_observe; state=$?
  if [ "$state" -eq 4 ]; then readiness_observe; state=$?; fi
  case "$state" in
    0|1) ;;
    2) readiness_abort pre-wait "$kind" "$pid" 'helper stopped' ;;
    *) readiness_abort pre-wait "$kind" "$pid" 'helper identity unavailable' ;;
  esac

  builtin wait "$pid"
  status=$?
  [ -z "$BH_EXIT_STATUS" ] || request_exit "$BH_EXIT_STATUS"

  readiness_observe; state=$?
  if [ "$state" -eq 4 ]; then readiness_observe; state=$?; fi
  [ "$status" -ne 127 ] || readiness_abort wait "$kind" "$pid" 'helper status unavailable (127)'
  [ "$state" -eq 0 ] || readiness_abort post-wait "$kind" "$pid" 'helper retirement unproved'
  readiness_retire
  return "$status"
}

readiness_cleanup_signal() {
  local deadline="$1" state
  [ "$SECONDS" -lt "$deadline" ] || return 0
  readiness_observe; state=$?
  [ "$SECONDS" -lt "$deadline" ] || return 0
  case "$state" in
    0) readiness_retire; return 0 ;;
    1|2) builtin kill -TERM -- "$BH_TRANSIENT_PID" 2>/dev/null || true ;;
    *) return 0 ;;
  esac
  [ "$SECONDS" -lt "$deadline" ] || return 0
  readiness_observe; state=$?
  [ "$SECONDS" -lt "$deadline" ] || return 0
  case "$state" in
    0) readiness_retire ;;
    2) builtin kill -CONT -- "$BH_TRANSIENT_PID" 2>/dev/null || true ;;
  esac
}

cleanup() {
  # EXIT also runs after startup failure; never interrupt its owned snapshot.
  trap '' INT TERM HUP
  echo ""
  echo "🛑 正在关闭 BusinessHub Studio 前后端服务..."
  local pid BH_CLEANUP_PIDS="$BH_OWN_PIDS" interrupted="$BH_INTERRUPTED_SPAWN"
  local remaining deadline service_retry helper_retry state
  if [[ -n "$BH_TRANSIENT_PID" && "$BH_TRANSIENT_CLEANUP_FAILED" -eq 1 ]]; then
    readiness_failure cleanup "$BH_TRANSIENT_KIND" "$BH_TRANSIENT_PID" 'previous cleanup could not prove retirement'
    return 1
  fi
  BH_OWN_PIDS=""
  BH_INTERRUPTED_SPAWN=""
  deadline=$((SECONDS + 5)) service_retry=$((SECONDS + 1)) helper_retry=$((SECONDS + 1))
  if [ -n "$BH_TRANSIENT_PID" ]; then
    BH_TRANSIENT_CLEANUP_FAILED=1
    readiness_cleanup_signal "$deadline"
  fi
  for pid in $BH_CLEANUP_PIDS; do
    if own_job_active "$pid"; then
      kill_own_tree "$pid"
    fi
  done
  # Signal every root first; one slow root must not postpone another root's TERM.
  # Never wait unboundedly on a service that ignores shutdown.
  while :; do
    remaining=0
    if [[ -n "$BH_TRANSIENT_PID" && "$SECONDS" -lt "$deadline" ]]; then
      readiness_observe; state=$?
      if [ "$SECONDS" -lt "$deadline" ]; then
        if [ "$state" -eq 0 ]; then
          readiness_retire
        elif [ "$SECONDS" -ge "$helper_retry" ]; then
          readiness_cleanup_signal "$deadline"
          helper_retry=$((SECONDS + 1))
        fi
      fi
    fi
    for pid in $BH_CLEANUP_PIDS; do
      if own_job_active "$pid" && builtin kill -0 "$pid" 2>/dev/null; then
        remaining=1
        # A just-spawned service can cross exec/handler setup after the first TERM.
        # Retry only that interrupted spawn, with fresh ownership for every signal.
        if [ "$pid" = "$interrupted" ] && [ "$SECONDS" -ge "$service_retry" ] && [ "$SECONDS" -lt "$deadline" ]; then
          kill_own_tree "$pid"
          service_retry=$((SECONDS + 1))
        fi
      fi
    done
    [[ "$remaining" -ne 0 || -n "$BH_TRANSIENT_PID" ]] || return 0
    [ "$SECONDS" -lt "$deadline" ] || break
    sleep 0.05
  done
  if [ -n "$BH_TRANSIENT_PID" ]; then
    readiness_failure cleanup "$BH_TRANSIENT_KIND" "$BH_TRANSIENT_PID" 'helper retirement unproved at shutdown deadline'
  fi
  if [ "$remaining" -ne 0 ]; then
    echo "❌ 自有服务未在关闭期限内退出。" >&2
  fi
  return 1
}

wait_url() {
  local url="$1"
  local retries="${2:-40}"
  local pid="${3:-}"
  local i=0 result=1
  while [ "$i" -lt "$retries" ]; do
    own_job_running "$pid" || break
    if run_readiness_helper probe node -e "fetch('$url').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then
      own_job_running "$pid" && result=0
      break
    fi
    run_readiness_helper delay sleep 0.5
    i=$((i + 1))
  done
  return "$result"
}

# 运行时由 Node 自己加载 .env（--env-file），绝不在 shell 中 source 密钥文件，也不打印其内容。
# 参数整体加引号：项目路径含空格时 --env-file 仍是一个完整参数（不被词分割）。
start_server() {
  local root="$1" pid
  BH_REGISTERING=1
  if [ -f "$root/server/.env" ]; then
    (cd "$root/server" && PORT=4180 HOST=127.0.0.1 exec node --env-file="$root/server/.env" dist/index.js) < /dev/null &
  else
    (cd "$root/server" && PORT=4180 HOST=127.0.0.1 exec node dist/index.js) < /dev/null &
  fi
  pid=$!
  finish_registration "$pid"
}

start_app() {
  local root="$1" pid
  BH_REGISTERING=1
  (cd "$root/app" && exec ./node_modules/.bin/vite --host 127.0.0.1 --port 4173 --strictPort) < /dev/null &
  pid=$!
  finish_registration "$pid"
}

main() {
  local ROOT_DIR server_pid app_pid
  ROOT_DIR="$(find_root)" || {
    echo "========================================================"
    echo "❌ 未找到 businesshub-studio 项目目录。"
    echo "请先把 businesshub-studio-fullstack.zip 解压，"
    echo "然后双击 businesshub-studio 文件夹内的 start-businesshub.command。"
    echo "========================================================"
    pause_on_exit
    exit 1
  }

  load_node_paths

  if ! node_version_ok; then
    echo "========================================================"
    echo "⚠️  需要 Node.js 22.5.0 或更高版本（当前检测到：$(node_version)）。"
    echo "正在打开 Node.js 下载页（Intel Mac 请选择 x64 的 .pkg 安装包）..."
    echo "========================================================"
    if command -v open >/dev/null 2>&1; then
      open "https://nodejs.org/zh-cn/download"
    fi
    pause_on_exit
    exit 1
  fi

  command -v npm >/dev/null 2>&1 || fail "未找到 npm，请重新安装包含 npm 的 Node.js。"

  echo "========================================================"
  echo "🚀 BusinessHub Studio v0.3.0 全栈工作台启动器"
  echo "📂 项目目录: $ROOT_DIR"
  echo "🟢 Node 版本: $(node -v)"
  echo "========================================================"

  # 先确认端口空闲：拒绝启动时绝不初始化配置、绝不重装正在被占用的服务依赖
  require_ports_free || { pause_on_exit; exit 1; }
  init_env_file "$ROOT_DIR"
  install_deps "$ROOT_DIR" || fail "依赖安装失败（npm ci），请检查网络连接与锁文件后重试。" $?

  trap cleanup EXIT
  trap 'request_exit 130' INT
  trap 'request_exit 143' TERM
  trap 'request_exit 129' HUP
  # 让每个后台服务自成进程组，清理时只杀自己的组
  set -m

  echo "⚙️  正在编译并启动双轨后端服务 (http://127.0.0.1:4180)..."
  (cd "$ROOT_DIR/server" && npm run build) || fail "后端编译失败，请检查上方输出日志。"
  start_server "$ROOT_DIR"
  server_pid=$!
  if ! wait_url "http://127.0.0.1:4180/api/v1/health" 40 "$server_pid"; then
    fail "后端服务启动失败或超时，请检查上方输出日志。"
  fi

  [ -z "$BH_EXIT_STATUS" ] || request_exit "$BH_EXIT_STATUS"
  echo "🎨 正在启动前端可视化工作台 (http://127.0.0.1:4173)..."
  [ -z "$BH_EXIT_STATUS" ] || request_exit "$BH_EXIT_STATUS"
  start_app "$ROOT_DIR"
  app_pid=$!
  if ! wait_url "http://127.0.0.1:4173" 40 "$app_pid"; then
    fail "前端服务启动失败或超时，请检查上方输出日志。"
  fi

  own_job_running "$server_pid" || fail "后端服务已退出，启动失败。"
  own_job_running "$app_pid" || fail "前端服务已退出，启动失败。"

  [ -z "$BH_EXIT_STATUS" ] || request_exit "$BH_EXIT_STATUS"
  echo ""
  echo "========================================================"
  echo "✅ BusinessHub Studio v0.3.0 已成功启动！"
  echo "👉 前端操作后台: http://127.0.0.1:4173"
  echo "🔑 模型与 Shopify 配置: $ROOT_DIR/server/.env"
  echo "💡 使用期间请保持本终端窗口开启；关闭窗口或按 Ctrl+C 即可停止服务。"
  echo "========================================================"

  if command -v open >/dev/null 2>&1; then
    open "http://127.0.0.1:4173"
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://127.0.0.1:4173" >/dev/null 2>&1 || true
  fi

  wait
}

# 被 source 时只暴露函数供测试使用，不自动执行 main
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  main "$@"
fi
