#!/usr/bin/env bash
# BusinessHub Studio v0.3.0 — macOS 双击一键启动脚本
# 用法：解压 businesshub-studio-fullstack.zip 后，直接双击文件夹内的 start-businesshub.command 即可启动。

set -u

pause_on_exit() {
  echo ""
  read -r -p "按回车键关闭此窗口..." _ || true
}

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# 1. 自动定位项目根目录（支持放在项目内、项目同级目录、成果/下载/桌面目录）
ROOT_DIR=""
for candidate in \
  "$SCRIPT_DIR" \
  "$SCRIPT_DIR/businesshub-studio" \
  "$HOME/成果/businesshub-studio" \
  "$HOME/Downloads/businesshub-studio" \
  "$HOME/Desktop/businesshub-studio"; do
  if [ -f "$candidate/app/package.json" ] && [ -f "$candidate/server/package.json" ]; then
    ROOT_DIR="$candidate"
    break
  fi
done

if [ -z "$ROOT_DIR" ]; then
  echo "========================================================"
  echo "❌ 未找到 businesshub-studio 项目目录。"
  echo "请先把 businesshub-studio-fullstack.zip 解压，"
  echo "然后双击 businesshub-studio 文件夹内的 start-businesshub.command。"
  echo "========================================================"
  pause_on_exit
  exit 1
fi

# 2. 加载 macOS 常见 Node.js 路径（Intel /usr/local/bin、Apple Silicon /opt/homebrew/bin、Volta、NVM、fnm）
export PATH="/usr/local/bin:/opt/homebrew/opt/node@22/bin:/opt/homebrew/bin:$HOME/.volta/bin:$PATH"

if [ -s "$HOME/.nvm/nvm.sh" ]; then
  # shellcheck disable=SC1090
  . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1 || true
fi

if command -v fnm >/dev/null 2>&1; then
  eval "$(fnm env 2>/dev/null)" || true
fi

get_node_major() {
  if command -v node >/dev/null 2>&1; then
    node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo "0"
  else
    echo "0"
  fi
}

NODE_MAJOR="$(get_node_major)"
if [ "$NODE_MAJOR" -lt 22 ] && [ -d "$HOME/.nvm/versions/node" ]; then
  LATEST_NVM_NODE="$(find "$HOME/.nvm/versions/node" -maxdepth 1 -type d -name 'v2[2-9]*' | sort -V | tail -n 1)"
  if [ -n "$LATEST_NVM_NODE" ] && [ -x "$LATEST_NVM_NODE/bin/node" ]; then
    export PATH="$LATEST_NVM_NODE/bin:$PATH"
    NODE_MAJOR="$(get_node_major)"
  fi
fi

if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "========================================================"
  echo "⚠️  需要 Node.js 22 或更高版本（当前检测到：$(command -v node >/dev/null 2>&1 && node -v || echo '未安装')）。"
  echo "正在打开 Node.js 下载页（Intel Mac 请选择 x64 的 .pkg 安装包）..."
  echo "========================================================"
  if command -v open >/dev/null 2>&1; then
    open "https://nodejs.org/zh-cn/download"
  fi
  pause_on_exit
  exit 1
fi

echo "========================================================"
echo "🚀 BusinessHub Studio v0.3.0 全栈工作台启动器"
echo "📂 项目目录: $ROOT_DIR"
echo "🟢 Node 版本: $(node -v) | npm 版本: $(npm -v)"
echo "========================================================"

# 3. 首次运行自动初始化环境变量与前后端依赖
if [ ! -f "$ROOT_DIR/server/.env" ] && [ -f "$ROOT_DIR/server/.env.example" ]; then
  cp "$ROOT_DIR/server/.env.example" "$ROOT_DIR/server/.env"
  echo "✅ 已初始化 server/.env（如需配置 OpenAI / Anthropic / Gemini / Shopify 密钥可编辑该文件）"
fi

if [ ! -d "$ROOT_DIR/server/node_modules" ]; then
  echo "📦 正在安装后端服务依赖 (server)..."
  (cd "$ROOT_DIR/server" && npm install --ignore-scripts) || {
    echo "❌ 后端依赖安装失败，请检查网络连接后重试。"
    pause_on_exit
    exit 1
  }
fi

if [ ! -d "$ROOT_DIR/app/node_modules" ]; then
  echo "📦 正在安装前端页面依赖 (app)..."
  (cd "$ROOT_DIR/app" && npm install --ignore-scripts) || {
    echo "❌ 前端依赖安装失败，请检查网络连接后重试。"
    pause_on_exit
    exit 1
  }
fi

# 若 4180 或 4173 仍残留旧版本进程，先安全释放以便加载最新代码
if command -v lsof >/dev/null 2>&1; then
  OLD_SRV_PIDS="$(lsof -ti tcp:4180 2>/dev/null || true)"
  if [ -n "$OLD_SRV_PIDS" ]; then
    echo "🔄 正在重启旧版 4180 后端服务以加载最新更新..."
    kill $OLD_SRV_PIDS 2>/dev/null || true
    sleep 0.6
  fi
  OLD_APP_PIDS="$(lsof -ti tcp:4173 2>/dev/null || true)"
  if [ -n "$OLD_APP_PIDS" ]; then
    echo "🔄 正在重启旧版 4173 前端服务以加载最新界面..."
    kill $OLD_APP_PIDS 2>/dev/null || true
    sleep 0.6
  fi
fi

SERVER_PID=""
APP_PID=""

cleanup() {
  echo ""
  echo "🛑 正在关闭 BusinessHub Studio 前后端服务..."
  if [ -n "$APP_PID" ] && kill -0 "$APP_PID" 2>/dev/null; then
    kill "$APP_PID" 2>/dev/null || true
  fi
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup INT TERM EXIT

wait_url() {
  local url="$1"
  local retries="${2:-40}"
  local i=0
  while [ "$i" -lt "$retries" ]; do
    if node -e "fetch('$url').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
      return 0
    fi
    sleep 0.5
    i=$((i + 1))
  done
  return 1
}

echo "⚙️  正在编译并启动双轨后端服务 (http://127.0.0.1:4180)..."
(cd "$ROOT_DIR/server" && npm run build && PORT=4180 HOST=127.0.0.1 npm start) &
SERVER_PID=$!
if ! wait_url "http://127.0.0.1:4180/api/v1/health" 40; then
  echo "❌ 后端服务启动超时，请检查上方输出日志。"
  pause_on_exit
  exit 1
fi

echo "🎨 正在启动前端可视化工作台 (http://127.0.0.1:4173)..."
(cd "$ROOT_DIR/app" && ./node_modules/.bin/vite --host 127.0.0.1 --port 4173 --strictPort) &
APP_PID=$!
if ! wait_url "http://127.0.0.1:4173" 40; then
  echo "❌ 前端服务启动超时，请检查上方输出日志。"
  pause_on_exit
  exit 1
fi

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
