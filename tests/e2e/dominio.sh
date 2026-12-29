#!/usr/bin/env bash
# Domínio canônico e HTTPS com o Caddyfile de produção e certificado local. Requer Docker, a web em 127.0.0.1:3000 e as portas 80 e 443 livres.
set -euo pipefail
cd "$(dirname "$0")/../.."
D=licita.localhost C=licita-dominio-teste
trap 'docker stop $C >/dev/null 2>&1 || true' EXIT
docker run -d --rm --name $C --network host --add-host web:127.0.0.1 -e DOMINIO=$D -v "$PWD/infra/Caddyfile:/etc/caddy/Caddyfile:ro" caddy:2 >/dev/null
pedir() { curl -sk --noproxy '*' --max-time 10 $(for h in $D www.$D; do echo "--resolve $h:80:127.0.0.1 --resolve $h:443:127.0.0.1"; done) "$@"; }
for _ in $(seq 30); do pedir -o /dev/null https://$D/entrar && break; sleep 0.5; done
conferir() { local r; r=$(pedir -o /dev/null -w '%{http_code} %{redirect_url}' "$2"); [ "$r" = "$3" ] && echo "ok   $1" || { echo "FALHA $1: veio '$r', esperado '$3'"; exit 1; }; }
conferir "http do domínio vai para https" "http://$D/a?b=1" "308 https://$D/a?b=1"
conferir "www em https vai para o canônico, permanente, com caminho e busca" "https://www.$D/a?b=1" "301 https://$D/a?b=1"
conferir "www em http vai direto ao canônico, num salto" "http://www.$D/a?b=1" "301 https://$D/a?b=1"
conferir "domínio canônico responde em https" "https://$D/entrar" "200 "
pedir -I https://$D/entrar | grep -i '^strict-transport-security: max-age=31536000' >/dev/null && echo "ok   HSTS no domínio" || { echo "FALHA HSTS"; exit 1; }
pedir -I https://www.$D/ | grep -i '^strict-transport-security' >/dev/null && echo "ok   HSTS no www" || { echo "FALHA HSTS no www"; exit 1; }
r=$(head -c 5000000 /dev/zero | pedir -o /dev/null -w '%{http_code}' -X POST -H "content-type: application/json" --data-binary @- https://$D/api/v1/webhooks/whatsapp); case $r in 4??|5??) echo "ok   corpo acima de 4 MB recusado ($r)";; *) echo "FALHA corpo gigante: $r"; exit 1;; esac
