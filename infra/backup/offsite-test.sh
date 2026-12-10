#!/usr/bin/env bash
# Test de offsite.sh sans GCP (issue #42) : un faux serveur local joue le serveur de métadonnées et l'API
# Cloud Storage. Il vérifie le comportement du script, pas les droits IAM ni le vrai service.
# Prérequis : bash, curl, python3, sous Linux. Usage : bash infra/backup/offsite-test.sh
set -euo pipefail

cd "$(dirname "$0")"
work="$(mktemp -d)"
server=""
cleanup() {
  if [[ -n "$server" ]]; then kill "$server" 2>/dev/null || true; fi
  find "$work" -mindepth 1 -delete 2>/dev/null || true
  rmdir "$work" 2>/dev/null || true
}
trap cleanup EXIT

cat >"$work/fake.py" <<'PY'
import http.server, json, os, sys, urllib.parse

root = sys.argv[1]

class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, code, body=b""):
        self.send_response(code)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get("Metadata-Flavor") != "Google":
            return self.reply(403)
        self.reply(200, json.dumps({"access_token": "fake-token", "expires_in": 3599}).encode())

    def do_POST(self):
        data = self.rfile.read(int(self.headers["Content-Length"]))
        query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        name = query["name"][0].replace("/", "_")
        if os.path.exists(os.path.join(root, "fail-dumps")) and name.endswith(".age"):
            return self.reply(503)
        if self.headers.get("Authorization") != "Bearer fake-token" or query["ifGenerationMatch"] != ["0"]:
            return self.reply(401)
        target = os.path.join(root, "bucket", name)
        if os.path.exists(target):
            return self.reply(412)
        with open(target, "wb") as handle:
            handle.write(data)
        self.reply(200)

server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
with open(os.path.join(root, "port"), "w") as handle:
    handle.write(str(server.server_port))
server.serve_forever()
PY

mkdir "$work/bucket" "$work/backups"
python3 "$work/fake.py" "$work" &
server=$!
for _ in $(seq 50); do [[ -s "$work/port" ]] && break; sleep 0.1; done
address="127.0.0.1:$(<"$work/port")"

export BACKUP_GCS_BUCKET=test-bucket PGDATABASE=chatisen BACKUP_DIR="$work/backups"
export GCE_METADATA_HOST="$address" GCS_API_URL="http://$address"

fail() { echo "ÉCHEC : $1" >&2; exit 1; }

make_backup() {
  head -c 4096 /dev/urandom >"$BACKUP_DIR/$1"
  (cd "$BACKUP_DIR" && sha256sum "$1" >"$1.sha256")
}

echo "== Envoi refusé : la sauvegarde locale reste, l'échec est journalisé"
first=chatisen-20260101T000000Z.dump.age
make_backup "$first"
touch "$work/fail-dumps"
# Échec attendu. --retry de curl attend quelques secondes sur un 503.
if bash offsite.sh 2>"$work/err.log"; then fail "code de sortie 0 malgré un refus"; fi
grep -q '"event":"backup_offsite_failed".*http 503' "$work/err.log" || fail "échec non journalisé"
(cd "$BACKUP_DIR" && sha256sum --check --quiet "$first.sha256") || fail "sauvegarde locale altérée"
[[ ! -f "$BACKUP_DIR/$first.offsite" && ! -f "$BACKUP_DIR/last_offsite_success" ]] || fail "envoi marqué réussi"

echo "== Passage suivant : la sauvegarde manquée est rattrapée avec la nouvelle"
rm "$work/fail-dumps"
second=chatisen-20260101T060000Z.dump.age
make_backup "$second"
bash offsite.sh >"$work/out.log"
for name in "$first" "$second"; do
  cmp -s "$BACKUP_DIR/$name" "$work/bucket/postgres_$name" || fail "$name absent ou différent dans le bucket"
  [[ -f "$work/bucket/postgres_$name.sha256" ]] || fail "somme de $name absente du bucket"
done
[[ $(grep -c backup_offsite_succeeded "$work/out.log") -eq 2 ]] || fail "deux réussites attendues"
[[ -f "$BACKUP_DIR/last_offsite_success" ]] || fail "last_offsite_success absent"

echo "== Rien à envoyer, puis objet déjà présent (412) traité comme envoyé"
[[ -z "$(bash offsite.sh)" ]] || fail "un envoi a été refait"
rm "$BACKUP_DIR/$second.offsite"
[[ "$(bash offsite.sh)" == *backup_offsite_succeeded* ]] || fail "412 non traité comme déjà envoyé"

echo "Test offsite.sh : réussi"
