# Ensayo local de correo y PKCE · 8D.4B

El ensayo usa GoTrue 2.199.0, PostgreSQL 17.12 y Mailpit 1.31.3 reales. El cliente simula la apertura en frío y en caliente mediante los eventos de Capacitor. El retorno HTTPS es un dato de prueba y el adaptador web se invoca en memoria. Siguen pendientes las asociaciones firmadas y la apertura desde el correo en teléfonos físicos.

## Preparación

Usá Node 24 con las dependencias del repositorio instaladas, Docker Desktop local, Bash y OpenSSL. Las cuatro imágenes de Supabase deben estar en la caché local con los digest del bloque. La cuarta sólo aporta Node para servir la plantilla. En esta prueba se permite el alta de cuentas sintéticas y el OTP de seis dígitos vence en 22 segundos. El código de autorización PKCE tiene su propio plazo. [GoTrue 2.199.0 eleva los valores inferiores al mínimo de 300 segundos](https://github.com/supabase/auth/blob/v2.199.0/internal/conf/configuration.go#L1318-L1320). Estos ajustes y la plantilla que muestra las tres variantes son exclusivos del laboratorio.

Ejecutá este bloque en la raíz del checkout. Para incluir la prueba larga, cambiá `RUN_CODE_EXPIRY=0` por `RUN_CODE_EXPIRY=1` en la primera línea. Crea una red interna sin puertos publicados. Dos conexiones de loopback trasladan HTTP al contenedor correspondiente mediante `docker exec`. SMTP y PostgreSQL quedan dentro de la red. La clave de firma y la contraseña de base se generan de nuevo en cada ejecución. Usá un entorno privado, sin trazas del shell ni inspección completa de variables de Docker.

```bash
RUN_CODE_EXPIRY=0 bash <<'LAB'
set +x
set -eu
unset DOCKER_HOST
case "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" in unix://*) ;; *) exit 1 ;; esac
base=public.ecr.aws/supabase
pg=$base/postgres@sha256:1fe65f6411963e7aee04b9bbf4dbec784879cf179e447ca54b040454bb01e6a7
gotrue=$base/gotrue@sha256:85c8323c05854ba911a8b2968c513e7e1b4cf7ebf75a30124ae923e7127cf01f
mailpit=$base/mailpit@sha256:ed9b00c609e77e99c79b93f1178255ebc271868920f2c69a8d166bd5634ed10d
node_image=$base/storage-api@sha256:d41d83a851da27a16ad6e6910a96a4d448171e5db84070eb1edb721d3ae4921a
docker image inspect "$pg" "$gotrue" "$mailpit" "$node_image" --format '{{.Id}}' >/dev/null
lab="calori-8d4b-$(openssl rand -hex 6)"
net=$(docker network create --internal "$lab")
ids=()
retire() {
  for id in "${ids[@]-}"; do [ -z "$id" ] || docker rm -f "$id" >/dev/null; done
  docker network rm "$net" >/dev/null
}
trap retire EXIT
test "$(docker network inspect "$net" --format '{{.Internal}}')" = true
start() {
  local alias=$1
  shift
  cid=$(docker run -d --pull never --network "$net" --network-alias "$alias" --label "calori.lab=$lab" \
    --log-driver none --security-opt no-new-privileges --cap-drop ALL "$@")
  ids+=("$cid")
  test "$(docker inspect "$cid" --format '{{.HostConfig.LogConfig.Type}} {{len .HostConfig.PortBindings}}')" = 'none 0'
}
start db --user postgres --tmpfs /tmp:rw,mode=1777,size=192m --entrypoint sh "$pg" -ec '
  initdb -D /tmp/lab --encoding=UTF8 --no-locale --auth-local=trust --auth-host=reject >/dev/null
  echo "host postgres supabase_auth_admin samenet scram-sha-256" >> /tmp/lab/pg_hba.conf
  exec postgres -D /tmp/lab -k /tmp -c listen_addresses="*" -c log_statement=none \
    -c log_min_error_statement=panic -c log_min_messages=panic -c logging_collector=off'
db=$cid
for i in {1..60}; do docker exec "$db" pg_isready -qh /tmp && break; sleep 0.25; done
password=$(openssl rand -hex 32)
docker exec -i "$db" psql -q -h /tmp -v ON_ERROR_STOP=1 -U postgres postgres <<SQL
CREATE ROLE supabase_auth_admin LOGIN NOINHERIT CREATEROLE PASSWORD '$password';
CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin;
GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
ALTER ROLE supabase_auth_admin SET search_path=auth,public,extensions;
CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN; CREATE ROLE service_role NOLOGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
start templates --entrypoint node --user 1000 --read-only "$node_image" -e '
  require("http").createServer((req,res)=>{
    if (!["/confirm","/recover"].includes(req.url)) return res.writeHead(404).end()
    res.setHeader("Content-Type","text/html")
    res.end(`<a href="{{ .ConfirmationURL }}">continuar</a> <span id="otp">{{ .Token }}</span>
      <span id="hash">{{ .TokenHash }}</span> <a id="app" href="{{ .RedirectTo }}">abrir</a>`)
  }).listen(8888)'
start mail --tmpfs /tmp:rw,mode=1777,size=32m "$mailpit" --disable-version-check --smtp-disable-rdns \
  --quiet --database /tmp/mail.db --listen 0.0.0.0:8025 --smtp 0.0.0.0:1025
auth=http://127.0.0.1:58531
beta=https://api-beta.caloritracker.app/mobile/auth
export GOTRUE_DB_DATABASE_URL="postgresql://supabase_auth_admin:$password@db:5432/postgres?sslmode=disable"
GOTRUE_JWT_SECRET=$(openssl rand -hex 40)
export GOTRUE_JWT_SECRET
start auth -e GOTRUE_DB_DATABASE_URL -e GOTRUE_JWT_SECRET -e GOTRUE_DB_DRIVER=postgres -e GOTRUE_DB_NAMESPACE=auth \
  -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL="$auth" -e GOTRUE_SITE_URL="$auth" \
  -e GOTRUE_URI_ALLOW_LIST="$beta/callback,$beta/recovery,calorilab://auth/callback,calorilab://auth/recovery" \
  -e GOTRUE_JWT_ISSUER="$auth" -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
  -e GOTRUE_JWT_EXP=3600 -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_DISABLE_SIGNUP=false \
  -e GOTRUE_MAILER_AUTOCONFIRM=false -e GOTRUE_MAILER_OTP_LENGTH=6 -e GOTRUE_MAILER_OTP_EXP=22 -e GOTRUE_EXTERNAL_FLOW_STATE_EXPIRY_DURATION=300s \
  -e GOTRUE_SMTP_HOST=mail -e GOTRUE_SMTP_PORT=1025 -e GOTRUE_SMTP_ADMIN_EMAIL=noreply@example.invalid \
  -e GOTRUE_SMTP_SENDER_NAME="Local QA" -e GOTRUE_SMTP_MAX_FREQUENCY=1s \
  -e GOTRUE_RATE_LIMIT_EMAIL_SENT=500 -e GOTRUE_RATE_LIMIT_VERIFY=500 \
  -e GOTRUE_MAILER_TEMPLATES_CONFIRMATION=http://templates:8888/confirm \
  -e GOTRUE_MAILER_TEMPLATES_RECOVERY=http://templates:8888/recover \
  -e GOTRUE_MAILER_URLPATHS_CONFIRMATION=/verify -e GOTRUE_MAILER_URLPATHS_RECOVERY=/verify \
  -e GOTRUE_LOG_LEVEL=error -e LOG_LEVEL=error "$gotrue"
unset password GOTRUE_DB_DATABASE_URL GOTRUE_JWT_SECRET
for i in {1..60}; do docker exec "$db" busybox nc -zw 1 auth 9999 && break; sleep 0.25; done
node --input-type=module - "$db" <<'RELAY'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
const servers = []
for (const [port, host, target] of [[58531,'auth','9999'], [58534,'mail','8025']]) {
  const server = createServer(socket => {
    const p = spawn('docker', ['exec','-i',process.argv[2],'busybox','nc','-w','20',host,target],
      { stdio: ['pipe','pipe','ignore'] })
    socket.on('error', () => socket.destroy()).on('close', () => p.kill())
    p.stdin.on('error', () => socket.destroy())
    socket.pipe(p.stdin)
    p.stdout.pipe(socket)
  })
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  servers.push(server)
}
const runs = process.env.RUN_CODE_EXPIRY === '1' ? [[], ['--code-expiry']] : [[]]
for (const flags of runs) {
  const test = spawn(process.execPath, ['scripts/mobile/rehearse-beta-auth.mjs','--local-only',...flags], { stdio:'inherit' })
  const [code] = await once(test,'exit')
  if (code !== 0) { process.exitCode = code ?? 1; break }
}
for (const server of servers) server.close()
RELAY
LAB
```

## Lectura y retiro

El bloque ejecuta `node scripts/mobile/rehearse-beta-auth.mjs --local-only` y, si se seleccionó la prueba larga, ejecuta `node scripts/mobile/rehearse-beta-auth.mjs --local-only --code-expiry` antes de cerrar los puertos. GoTrue escucha detrás de `127.0.0.1:58531` y Mailpit detrás de `127.0.0.1:58534`. Si alguno de esos puertos ya está ocupado, se interrumpe antes de iniciar altas. La primera pasada espera 24 segundos para los OTP. La segunda espera algo más de cinco minutos después de verificar el enlace y conserva el verificador PKCE válido. El canje vencido debe devolver HTTP 422 y `flow_state_expired`, sin crear sesión. Exigí salida cero y `passed: true` en cada pasada. Ante un error, conservá sólo la fase y el motivo saneados. Nunca copies mensajes, enlaces de verificación, respuestas de sesión ni variables del contenedor.

El bloque comprueba la red interna, el registro de Docker deshabilitado y la ausencia de puertos publicados. El cliente contrasta sus diagnósticos con los secretos observados. Eso no prueba la política de registros de un proveedor alojado. Al salir se retiran por ID sólo los contenedores creados en esa ejecución y su red. Datos y correo desaparecen con los montajes temporales. Ante un cierre forzado, revisá los ID con `docker ps -a --filter label=calori.lab` y la red correspondiente antes de retirar exclusivamente los recursos del ensayo interrumpido.
