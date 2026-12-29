#!/usr/bin/env bash
# Prepara a VPS para o Cada Ovelha. Roda uma vez, como root; pode repetir sem problema (ex.: depois de acertar o DNS).
# Do seu computador, na pasta do projeto:
#
#   ssh root@IP_DA_VPS 'bash -s' -- "$(cat ~/.ssh/id_ed25519.pub)" < scripts/vps/instalar.sh
#
# Cria: usuário próprio sem sudo (só pode reiniciar o próprio serviço), serviço com limite de memória, site no Nginx,
# HTTPS e o backup de domingo. Não mexe nos outros sites da VPS e não publica nada: isso é o publicar.sh.
set -euo pipefail

APP=cadaovelha
DOMINIO=cadaovelha.com.br
BASE=/srv/$APP
PORTA=3100
# O primeiro arquivo em ordem alfabética vira o site padrão do Nginx; "zz-" deixa os que já existem na frente.
SITE=/etc/nginx/sites-available/zz-$APP
ATIVO=/etc/nginx/sites-enabled/zz-$APP
WEBROOT=/var/www/$APP
CERT=/etc/letsencrypt/live/$DOMINIO

passo() { echo; echo "→ $*"; }
erro() { echo "✗ $*" >&2; exit 1; }

conferir() {
  [ "$(id -u)" = 0 ] || erro "Rode como root."
  case "$CHAVE" in
    ssh-ed25519\ *|ssh-rsa\ *|ecdsa-*\ *) ;;
    *) erro "Faltou a chave pública (veja o comando no começo deste arquivo)." ;;
  esac
  local c
  for c in node npm git curl flock nginx certbot visudo; do command -v "$c" >/dev/null || erro "Falta instalar: $c"; done
  [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || erro "O Node precisa ser 22 ou mais novo."
  nginx -t 2>/dev/null || erro "O Nginx já está com erro antes da instalação. Veja: nginx -t"
  if ss -ltnH "sport = :$PORTA" | grep -q . && ! systemctl is-active -q "$APP"; then
    erro "A porta $PORTA já está em uso por outro programa."
  fi
  if sshd -T 2>/dev/null | grep -qiE '^(allowusers|allowgroups) '; then
    echo "  atenção: o SSH só aceita usuários listados. Inclua '$APP' em AllowUsers/AllowGroups."
  fi
}

usuario() {
  passo "Usuário $APP e pasta $BASE"
  id "$APP" >/dev/null 2>&1 || useradd --system --user-group --home-dir "$BASE" --no-create-home --shell /bin/bash "$APP"
  install -d -o "$APP" -g "$APP" -m 750 "$BASE" "$BASE/releases"
  install -d -o "$APP" -g "$APP" -m 700 "$BASE/.ssh"
  touch "$BASE/.ssh/authorized_keys"
  grep -qxF "$CHAVE" "$BASE/.ssh/authorized_keys" || echo "$CHAVE" >> "$BASE/.ssh/authorized_keys"
  chown "$APP:$APP" "$BASE/.ssh/authorized_keys"
  chmod 600 "$BASE/.ssh/authorized_keys"

  # A única coisa que este usuário faz como root: reiniciar o próprio serviço.
  local regra
  regra=$(mktemp)
  echo "$APP ALL=(root) NOPASSWD: /usr/bin/systemctl restart $APP" > "$regra"
  visudo -cf "$regra" >/dev/null || erro "Regra do sudo inválida; nada foi instalado."
  install -m 440 -o root -g root "$regra" "/etc/sudoers.d/$APP"
  rm -f "$regra"
}

servico() {
  passo "Serviço $APP (porta $PORTA, só dentro da VPS)"
  cat > "/etc/systemd/system/$APP.service" <<UNIT
[Unit]
Description=Cada Ovelha
After=network-online.target
Wants=network-online.target

[Service]
User=$APP
Group=$APP
WorkingDirectory=$BASE/atual
# "localhost" e não "127.0.0.1": com o número, o Next não reconhece o próprio endereço e o login do Clerk trava tudo.
ExecStart=/usr/bin/env node node_modules/next/dist/bin/next start -H localhost -p $PORTA
Environment=NODE_ENV=production
Environment="NODE_OPTIONS=--max-old-space-size=640 --dns-result-order=ipv4first"
# A Vercel roda em UTC; o mesmo fuso aqui mantém as datas iguais.
Environment=TZ=UTC
Restart=always
RestartSec=3
# Passou disso, só este serviço reinicia; o resto da VPS não sente.
MemoryMax=1G
# Não enxerga as pastas dos outros usuários e só grava na própria.
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ReadWritePaths=$BASE

[Install]
WantedBy=multi-user.target
UNIT

  # Backup de domingo: a mesma rota que a Vercel chama. O segredo sai do .env e não aparece na lista de processos.
  cat > "/usr/local/bin/$APP-backup" <<'BACKUP'
#!/usr/bin/env bash
set -euo pipefail
SEGREDO=$(sed -n 's/^CRON_SECRET=//p' __BASE__/.env | tr -d "\"'")
[ -n "$SEGREDO" ] || { echo "CRON_SECRET não está no .env" >&2; exit 1; }
printf 'header = "Authorization: Bearer %s"\n' "$SEGREDO" |
  curl -fsS --max-time 120 -K - http://127.0.0.1:__PORTA__/api/cron/backup
BACKUP
  sed -i "s#__BASE__#$BASE#; s#__PORTA__#$PORTA#" "/usr/local/bin/$APP-backup"
  chmod 755 "/usr/local/bin/$APP-backup"
  cat > "/etc/systemd/system/$APP-backup.service" <<UNIT
[Unit]
Description=Backup semanal do Cada Ovelha
After=$APP.service

[Service]
Type=oneshot
User=$APP
ExecStart=/usr/local/bin/$APP-backup
UNIT
  # Uma hora depois do horário da Vercel: enquanto os dois existirem, o segundo vê o backup do dia e não repete.
  cat > "/etc/systemd/system/$APP-backup.timer" <<UNIT
[Unit]
Description=Backup do Cada Ovelha todo domingo

[Timer]
OnCalendar=Sun *-*-* 07:30:00 UTC
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable -q "$APP.service"
  systemctl enable -q --now "$APP-backup.timer"
}

# Escreve o site no Nginx. Se o Nginx recusar, volta ao que era e não recarrega.
site() {
  local antes="" saida
  if [ -f "$SITE" ]; then antes=$(mktemp); cp "$SITE" "$antes"; fi
  cat > "$SITE"
  ln -sfn "$SITE" "$ATIVO"
  if ! saida=$(nginx -t 2>&1); then
    echo "$saida" >&2
    if [ -n "$antes" ]; then cp "$antes" "$SITE"; else rm -f "$ATIVO" "$SITE"; fi
    erro "O Nginx recusou a configuração. Desfiz a mudança; os outros sites continuam no ar."
  fi
  if [ -n "$antes" ]; then rm -f "$antes"; fi
  systemctl reload nginx
}

site_http() {
  site <<NGINX
server {
    listen 80;
    listen [::]:80;
    server_name $DOMINIO www.$DOMINIO;
    location /.well-known/acme-challenge/ { root $WEBROOT; }
    location / { return 503; }
}
NGINX
}

site_https() {
  site <<NGINX
# Gerado por scripts/vps/instalar.sh do Cada Ovelha.
server {
    listen 80;
    listen [::]:80;
    server_name $DOMINIO www.$DOMINIO;
    location /.well-known/acme-challenge/ { root $WEBROOT; }
    location / { return 301 https://$DOMINIO\$request_uri; }
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name www.$DOMINIO;
    ssl_certificate $CERT/fullchain.pem;
    ssl_certificate_key $CERT/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    return 301 https://$DOMINIO\$request_uri;
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name $DOMINIO;
    server_tokens off;
    client_max_body_size 10M;
    ssl_certificate $CERT/fullchain.pem;
    ssl_certificate_key $CERT/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;

    location / {
        proxy_pass http://127.0.0.1:$PORTA;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        # Só o IP de verdade, nunca o que o visitante mandar: o limite de tentativas (lib/rate-limit.ts) usa este valor.
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_read_timeout 90s;
        # Cabeçalhos do login são grandes.
        proxy_buffer_size 16k;
        proxy_buffers 8 16k;
    }
}
NGINX
}

# O Nginx leva um instante para usar a configuração nova depois do reload, por isso tenta algumas vezes.
chega_aqui() {
  local _
  for _ in 1 2 3 4 5 6; do
    [ "$(curl -s --max-time 5 "http://$1/.well-known/acme-challenge/teste" || true)" = "$2" ] && return 0
    sleep 2
  done
  return 1
}

https() {
  passo "Site no Nginx e HTTPS"
  install -d -m 755 "$WEBROOT"
  if [ ! -f "$CERT/fullchain.pem" ]; then
    site_http
    # Confere se o domínio chega a esta VPS antes de pedir o certificado (erros repetidos bloqueiam por uma hora).
    local prova d
    prova=$(head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')
    install -d -m 755 "$WEBROOT/.well-known/acme-challenge"
    echo "$prova" > "$WEBROOT/.well-known/acme-challenge/teste"
    chmod 644 "$WEBROOT/.well-known/acme-challenge/teste"
    for d in "$DOMINIO" "www.$DOMINIO"; do
      if ! chega_aqui "$d" "$prova"; then
        rm -f "$WEBROOT/.well-known/acme-challenge/teste"
        echo "  $d ainda não aponta para esta VPS. Acerte o DNS, espere uns minutos e rode este script de novo."
        return 0
      fi
    done
    rm -f "$WEBROOT/.well-known/acme-challenge/teste"
    certbot certonly --webroot -w "$WEBROOT" -d "$DOMINIO" -d "www.$DOMINIO" --non-interactive --agree-tos \
      --keep-until-expiring --deploy-hook "systemctl reload nginx"
  fi
  site_https
  HTTPS_OK=1
}

main() {
  CHAVE="$*"
  HTTPS_OK=0
  conferir
  usuario
  servico
  https
  echo
  if [ "$HTTPS_OK" = 1 ]; then
    echo "✓ VPS pronta. Agora, no seu computador: ./scripts/vps/publicar.sh --env"
  else
    echo "✓ Usuário e serviço prontos. Falta só o HTTPS, por causa do DNS."
  fi
}

# Tudo em funções e sem entrada: nenhum comando "come" o resto do script que chega pelo ssh.
main "$@" </dev/null
