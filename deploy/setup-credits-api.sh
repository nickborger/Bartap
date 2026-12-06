#!/usr/bin/env bash
# One-time setup (safe to run again) of the Bar Tap check-ins and credits API
# on the same Oracle VM as the website. Run it from the unpacked repo:
#     bash deploy/setup-credits-api.sh bartap.duckdns.org
#
# What it does:
#   1. Installs Node.js 20 if the server doesn't have Node 18 or newer.
#   2. Asks you to paste the Firebase service account key (only the first time)
#      and saves it to /etc/bartap-api/service-account.json (readable by root and the API only).
#   3. Makes a random secret for the rotating check-in codes (only the first time;
#      it is kept on later runs so QR codes keep working).
#   4. Copies server/credits-api to /opt/bartap-api and installs its packages.
#   5. Installs and starts the "bartap-api" service (starts on boot, restarts if it stops).
#   6. Adds the /api/* route to Caddy (/etc/caddy/Caddyfile) and reloads Caddy.
set -euo pipefail

DOMAIN="${1:-bartap.duckdns.org}"
REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR=/opt/bartap-api
CONF_DIR=/etc/bartap-api
ENV_FILE=$CONF_DIR/api.env
KEY_FILE=$CONF_DIR/service-account.json
CADDYFILE=/etc/caddy/Caddyfile
PORT=8790

if [ ! -f "$REPO_DIR/server/credits-api/server.cjs" ]; then
  echo "Can't find server/credits-api/server.cjs. Run this from the unpacked Bartap folder."
  exit 1
fi

echo "==> 1/6 Node.js"
NODE_MAJOR=0
if command -v node >/dev/null 2>&1; then NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"; fi
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "   installing Node.js 20 (this takes a minute)"
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
echo "   node $(node -v), npm $(npm -v)"

echo "==> 2/6 Service user and the Firebase key"
id bartap-api >/dev/null 2>&1 || sudo useradd --system --no-create-home --shell /usr/sbin/nologin bartap-api
sudo mkdir -p "$CONF_DIR" "$APP_DIR"
sudo chmod 750 "$CONF_DIR"
sudo chown root:bartap-api "$CONF_DIR"

if ! sudo test -s "$KEY_FILE"; then
  echo
  echo "   Paste the WHOLE Firebase service account key now (it starts with { and ends with })."
  echo "   After pasting, press Enter once, then press Ctrl+D."
  echo
  TMP_KEY="$(mktemp)"
  cat > "$TMP_KEY"
  if ! node -e '
    const k = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    if (k.type !== "service_account" || !k.private_key || !k.client_email || !k.project_id) process.exit(2);
    console.log("   key OK for Firebase project: " + k.project_id);
  ' "$TMP_KEY"; then
    rm -f "$TMP_KEY"
    echo "   That doesn't look like a complete service account key. Run the script again and paste the whole file."
    exit 1
  fi
  sudo install -m 640 -o root -g bartap-api "$TMP_KEY" "$KEY_FILE"
  rm -f "$TMP_KEY"
else
  echo "   key already saved at $KEY_FILE (to replace it: sudo rm $KEY_FILE and run this again)"
fi

echo "==> 3/6 Settings ($ENV_FILE)"
if ! sudo test -s "$ENV_FILE"; then
  SECRET="$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 64)"
  sudo tee "$ENV_FILE" >/dev/null <<EOF
# Bar Tap credits API settings. Keep private: CHECKIN_MASTER_SECRET makes every bar's check-in code.
PORT=$PORT
GOOGLE_APPLICATION_CREDENTIALS=$KEY_FILE
CHECKIN_MASTER_SECRET=$SECRET
PUBLIC_URL=https://$DOMAIN
NODE_ENV=production
EOF
  sudo chown root:bartap-api "$ENV_FILE"
  sudo chmod 640 "$ENV_FILE"
  echo "   created"
else
  echo "   kept the existing settings"
fi

echo "==> 4/6 Installing the API in $APP_DIR"
for f in package.json package-lock.json server.cjs logic.cjs selftest.cjs; do
  [ -f "$REPO_DIR/server/credits-api/$f" ] && sudo install -m 644 "$REPO_DIR/server/credits-api/$f" "$APP_DIR/$f"
done
cd "$APP_DIR"
if [ -f package-lock.json ]; then sudo npm ci --omit=dev --no-audit --no-fund; else sudo npm install --omit=dev --no-audit --no-fund; fi
sudo node selftest.cjs
cd - >/dev/null

echo "==> 5/6 The bartap-api service"
sudo tee /etc/systemd/system/bartap-api.service >/dev/null <<EOF
[Unit]
Description=Bar Tap check-ins and credits API
After=network-online.target
Wants=network-online.target

[Service]
User=bartap-api
Group=bartap-api
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
ExecStart=$(command -v node) $APP_DIR/server.cjs
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable bartap-api >/dev/null 2>&1
sudo systemctl restart bartap-api
sleep 3
if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null; then
  echo "   bartap-api is running"
else
  echo "   bartap-api did not start. Last log lines:"
  sudo journalctl -u bartap-api -n 30 --no-pager
  exit 1
fi

echo "==> 6/6 Caddy route for /api/*"
if sudo grep -q "reverse_proxy 127.0.0.1:$PORT" "$CADDYFILE"; then
  echo "   already there"
else
  BACKUP="$CADDYFILE.before-credits-api.$(date +%Y%m%d%H%M%S)"
  sudo cp "$CADDYFILE" "$BACKUP"
  sudo python3 - "$CADDYFILE" "$PORT" <<'PY'
import sys, re
path, port = sys.argv[1], sys.argv[2]
text = open(path).read()
block = (
    "\t# ---- Bar Tap check-ins and credits API (deploy/setup-credits-api.sh) ----\n"
    "\thandle /api/* {\n"
    f"\t\treverse_proxy 127.0.0.1:{port}\n"
    "\t}\n\n"
)
marker = "\t# ---- The Bar Tap website ----"
if marker in text:
    text = text.replace(marker, block + marker, 1)
else:
    m = re.search(r"^[ \t]*handle[ \t]*\{[ \t]*$", text, re.M)
    if not m:
        sys.exit("Couldn't find where to add the /api route in the Caddyfile.")
    text = text[: m.start()] + block + text[m.start():]
open(path, "w").write(text)
PY
  if sudo caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1; then
    sudo systemctl reload caddy
    echo "   added and Caddy reloaded (backup: $BACKUP)"
  else
    sudo cp "$BACKUP" "$CADDYFILE"
    echo "   Caddy didn't accept the change, so the old Caddyfile was put back. Send a screenshot of:"
    echo "   sudo caddy validate --config $CADDYFILE --adapter caddyfile"
    exit 1
  fi
fi

sleep 2
echo
if curl -fsS "https://$DOMAIN/api/health" | grep -q bartap-credits-api; then
  echo "All set: https://$DOMAIN/api/health answers. Check-ins and credits can be turned on in Admin."
else
  echo "The API runs on the server, but https://$DOMAIN/api/health didn't answer yet. Wait a minute and open it in your browser."
fi
