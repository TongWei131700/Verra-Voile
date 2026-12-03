#!/usr/bin/env bash
set -euo pipefail

[[ $# == 2 && $EUID == 0 ]]
signer=$1
node=$2
[[ $("$node" -v) == v24.* ]]
ssh-keygen -lf "$signer" >/dev/null
read -r type key _ < "$signer"
[[ $type == ssh-ed25519 && $key =~ ^[A-Za-z0-9+/=]+$ ]]
signing_rule="verra-deploy namespaces=\"git\" $type $key"
if [[ -f /etc/verra-deploy/allowed_signers ]]; then
  [[ $(cat /etc/verra-deploy/allowed_signers) == "$signing_rule" ]]
fi

getent passwd verra-deploy >/dev/null || useradd --system --user-group --home-dir /var/lib/verra-deploy --shell /usr/sbin/nologin verra-deploy
install -d -m 0755 -o verra-deploy -g verra-deploy /var/lib/verra-deploy /var/lib/verra-deploy/public
install -d -m 0700 -o verra-deploy -g verra-deploy /var/lib/verra-deploy/{worker,.cache}
for cache in verra-ssg puppeteer; do
  rsync -a --chown=verra-deploy:verra-deploy "/home/admin/.cache/$cache" /var/lib/verra-deploy/.cache/
done
install -d -m 0755 /opt/verra-deploy-node/bin /etc/verra-deploy /usr/local/libexec/verra-deploy /var/backups/verra-deploy
install -m 0755 "$node" /opt/verra-deploy-node/bin/node
printf '%s\n' "$signing_rule" > /etc/verra-deploy/allowed_signers
source_dir=$(dirname -- "$(realpath -- "$0")")
install -m 0755 "$source_dir/release-frontend" /usr/local/libexec/verra-deploy/
install -m 0644 "$source_dir"/{activate-frontend.py,build-frontend.sh,worker.py} /usr/local/libexec/verra-deploy/
install -m 0644 "$source_dir"/verra-deploy.{service,timer} /etc/systemd/system/
systemctl daemon-reload

nginx_config=/etc/nginx/sites-enabled/verra-voile
release_root=/var/www/verra-voile-releases
current=$release_root/automation/current
install -d -m 0755 -o verra-deploy -g verra-deploy "$release_root/automation"
live=$(awk '$1 == "root" {sub(/;$/, "", $2); print $2}' "$nginx_config")
if [[ $live == "$current" ]]; then
  test -f "$current/index.html"
  nginx -t
  exit 0
fi
[[ $live =~ ^/var/www/verra-voile-releases/[^/]+/dist$ && -f $live/index.html ]]
if [[ -L $current ]]; then
  [[ $(readlink "$current") == "$live" ]]
else
  ln -s "$live" "$current"
fi
backup=$(mktemp /var/backups/verra-deploy/nginx.XXXXXXXX)
cp -p "$nginx_config" "$backup"
staged=$(mktemp /etc/nginx/verra-voile.XXXXXXXX)
chmod --reference="$nginx_config" "$staged"
python3 - "$nginx_config" "$staged" "$live" "$current" <<'PY'
import re
import sys
from pathlib import Path

source, dest, live, current = sys.argv[1:]
config = Path(source).read_text()
receipt = """
    location ~ "^/_verra-release/(?<release_receipt>(?:frontend|backend)-[0-9]{13}-[0-9a-f]{24}\\.json)$" {
        alias /var/lib/verra-deploy/public/$release_receipt;
        disable_symlinks on;
        default_type application/json;
        add_header Cache-Control "no-store" always;
    }
"""
updated, count = re.subn(r"(?m)^([ \t]*)root " + re.escape(live) + r";[ \t]*$",
                         lambda m: f"{m[1]}root {current};\n    disable_symlinks on from=$document_root;\n" + receipt, config)
if count != 1:
    raise SystemExit("Expected exactly one current frontend root")
Path(dest).write_text(updated)
PY
restore() {
  install -m 0644 "$backup" "$nginx_config"
  nginx -t && systemctl reload nginx
}
mv -T "$staged" "$nginx_config"
if ! nginx -t || ! systemctl reload nginx; then
  restore
  exit 1
fi
if ! curl -fsS --retry 2 --retry-delay 1 --max-time 10 --resolve www.europewedding.cn:443:127.0.0.1 https://www.europewedding.cn/ | cmp -s "$live/index.html" -; then
  restore
  exit 1
fi
