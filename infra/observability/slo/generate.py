"""Générateur des règles SLO et de leurs tests (ADR-0026).

Écrit infra/observability/slo.rules.yml et infra/observability/tests/slo.test.yml.
La CI relance ce script et échoue si les fichiers commités diffèrent : on modifie ICI, jamais les fichiers générés.
Aucune dépendance : bibliothèque standard seulement.
"""
import sys
from pathlib import Path

EXCL = '/metrics|/api/v1/health/.*|unmatched'
WINDOWS = ["5m", "30m", "1h", "6h", "3d"]

SLIS = [
  dict(id="rest_availability", camel="RestAvailability", slo=0.995, label="99.5",
       what="requêtes HTTP de l'API répondent par une erreur 5xx",
       expr=lambda w: f'(sum(rate(chatisen_http_requests_total{{status_class="5xx",route!~"{EXCL}"}}[{w}])) or vector(0)) / sum(rate(chatisen_http_requests_total{{route!~"{EXCL}"}}[{w}]))',
       traffic=lambda w: f'sum(increase(chatisen_http_requests_total{{route!~"{EXCL}"}}[{w}]))', min_events=100, unit="requêtes"),
  dict(id="rest_latency", camel="RestLatency", slo=0.99, label="99",
       what="requêtes HTTP de l'API dépassent 500 ms",
       expr=lambda w: f'1 - sum(rate(chatisen_http_request_duration_seconds_bucket{{le="0.5",route!~"{EXCL}"}}[{w}])) / sum(rate(chatisen_http_request_duration_seconds_count{{route!~"{EXCL}"}}[{w}]))',
       traffic=lambda w: f'sum(increase(chatisen_http_request_duration_seconds_count{{route!~"{EXCL}"}}[{w}]))', min_events=100, unit="requêtes"),
  dict(id="message_availability", camel="MessageAvailability", slo=0.995, label="99.5",
       what="envois de message (message:send) sont acquittés par une erreur interne",
       expr=lambda w: f'sum(rate(chatisen_message_send_total{{outcome="server_error"}}[{w}])) / sum(rate(chatisen_message_send_total{{outcome=~"ok|server_error"}}[{w}]))',
       traffic=lambda w: f'sum(increase(chatisen_message_send_total{{outcome=~"ok|server_error"}}[{w}]))', min_events=20, unit="envois"),
  dict(id="message_latency", camel="MessageLatency", slo=0.99, label="99",
       what="envois de message mettent plus de 500 ms à être acquittés",
       expr=lambda w: f'1 - sum(rate(chatisen_message_send_ack_seconds_bucket{{le="0.5"}}[{w}])) / sum(rate(chatisen_message_send_ack_seconds_count[{w}]))',
       traffic=lambda w: f'sum(increase(chatisen_message_send_ack_seconds_count[{w}]))', min_events=20, unit="envois"),
]
# (nom, fenêtre longue, fenêtre courte, taux de consommation, budget consommé, gravité) : tableau du cours (Google SRE, SLO 99,9 %)
# Les taux de consommation sont indépendants du SLO : seul le seuil de taux d'erreur change (taux × (1 − SLO)).
PAIRS = [("Fast", "1h", "5m", 14.4, "2 %", "page"), ("Medium", "6h", "30m", 6, "5 %", "page"), ("Slow", "3d", "6h", 1, "10 %", "ticket")]

def thr(burn, slo):  # seuil de taux d'erreur
    return f"{round(burn*(1-slo), 6):g}"

def rules():
    out = []
    out.append("""# SLO et alertes sur le taux de consommation du budget d'erreur (ADR-0026).
# FICHIER GÉNÉRÉ par infra/observability/slo/generate.py : ne pas le modifier ici. Les seuils sont calculés,
# jamais recopiés à la main, et la CI échoue si ce fichier diffère de la sortie du générateur.
#
# Cadre : multi-window, multi-burn-rate (cours SRE ISEN5 Ops J1, d'après le Workbook SRE de Google).
#   taux de consommation = taux d'erreur / (1 − SLO) ; budget d'erreur = 1 − SLO, sur 30 jours.
#   Une alerte exige la fenêtre LONGUE (tendance) ET la fenêtre COURTE (le problème est en cours).
#     Fast   : 1 h  et  5 min, taux 14,4  (2 % du budget de 30 jours en 1 h)   -> page
#     Medium : 6 h  et 30 min, taux 6     (5 % du budget en 6 h)               -> page
#     Slow   : 3 j  et  6 h,   taux 1     (10 % du budget en 3 jours)          -> ticket
#   Seuil de taux d'erreur = taux de consommation × (1 − SLO).
#
# Ajout propre au projet (absent du cours) : un MINIMUM DE TRAFIC sur la fenêtre longue. À faible trafic, un
# ratio n'est pas significatif (2 requêtes en échec sur 20 donneraient 10 %). Sans trafic, le ratio n'existe
# pas et aucune alerte ne part : la panne totale de l'API est couverte par ApiUnavailable (alerts.yml).
""")
    out.append("groups:")
    out.append("  - name: slo-error-ratios")
    out.append("    rules:")
    for s in SLIS:
        for w in WINDOWS:
            out.append(f"      - record: slo:{s['id']}:error_ratio_rate{w}")
            out.append(f"        expr: {s['expr'](w)}")
    out.append("  - name: slo-burn-rate-alerts")
    out.append("    rules:")
    for s in SLIS:
        b = 1 - s["slo"]
        for (name, lw, sw, burn, consumed, sev) in PAIRS:
            t = thr(burn, s["slo"])
            out.append(f"      - alert: {s['camel']}Burn{name}")
            out.append(f"        expr: >-")
            out.append(f"          slo:{s['id']}:error_ratio_rate{lw} > {t}")
            out.append(f"          and slo:{s['id']}:error_ratio_rate{sw} > {t}")
            out.append(f"          and {s['traffic'](lw)} >= {s['min_events']}")
            out.append(f"        labels:")
            out.append(f"          severity: {sev}")
            out.append(f"          sli: {s['id']}")
            out.append(f"          slo: \"{s['label']}\"")
            out.append(f"        annotations:")
            out.append(f"          summary: \"Budget d'erreur « {s['id']} » consommé au taux {str(burn).replace('.', ',')} (SLO {s['label']} %)\"")
            out.append(f"          description: \"Plus de {t_pct(t)} des {s['what']}, sur {lw} et sur {sw} : si cela continue, {consumed} du budget d'erreur de 30 jours est consommé en {lw}.\"")
            out.append(f"          runbook: \"docs/technical-report/12-monitoring-evaluation-operationnelle.md, section Budget d'erreur consommé\"")
    return "\n".join(out) + "\n"

def t_pct(t):
    v = float(t) * 100
    return f"{v:g} %".replace(".", ",")



S = {s["id"]: s for s in SLIS}

def ann(sli_id, pair_name):
    s = S[sli_id]
    name, lw, sw, burn, consumed, sev = [p for p in PAIRS if p[0] == pair_name][0]
    t = thr(burn, s["slo"])
    return {
      "summary": f"Budget d'erreur « {s['id']} » consommé au taux {str(burn).replace('.', ',')} (SLO {s['label']} %)",
      "description": f"Plus de {t_pct(t)} des {s['what']}, sur {lw} et sur {sw} : si cela continue, {consumed} du budget d'erreur de 30 jours est consommé en {lw}.",
      "runbook": "docs/technical-report/12-monitoring-evaluation-operationnelle.md, section Budget d'erreur consommé",
    }

def alert(sli_id, pair_name, firing, at):
    s = S[sli_id]
    sev = [p for p in PAIRS if p[0] == pair_name][0][5]
    e = {"eval_time": at, "alertname": f"{s['camel']}Burn{pair_name}"}
    if firing:
        e["exp_alerts"] = [{"exp_labels": {"severity": sev, "sli": s["id"], "slo": s["label"]}, "exp_annotations": ann(sli_id, pair_name)}]
    else:
        e["exp_alerts"] = []
    return e

HEALTHY = 480  # minutes de fonctionnement normal avant l'incident

def y(v, ind=0):  # mini sérialiseur YAML
    pad = "  " * ind
    out = []
    if isinstance(v, dict):
        for k, x in v.items():
            if isinstance(x, (dict, list)):
                out.append(f"{pad}{k}:"); out.append(y(x, ind + 1))
            else:
                out.append(f"{pad}{k}: {q(x)}")
    elif isinstance(v, list):
        for x in v:
            if isinstance(x, dict):
                items = list(x.items())
                first = True
                for k, xv in items:
                    prefix = f"{pad}- " if first else f"{pad}  "
                    first = False
                    if isinstance(xv, (dict, list)):
                        out.append(f"{prefix}{k}:"); out.append(y(xv, ind + 2))
                    else:
                        out.append(f"{prefix}{k}: {q(xv)}")
            else:
                out.append(f"{pad}- {q(x)}")
    return "\n".join(out)

def q(x):
    if isinstance(x, (int, float)) and not isinstance(x, bool): return str(x)
    s = str(x)
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'

def http(route, cls): return f'chatisen_http_requests_total{{method="GET",route="{route}",status_class="{cls}"}}'
R = "/api/v1/conversations"

def tests_yaml():
    tests = []
    def test(name, series, checks):
        tests.append({"name": name, "interval": "1m", "input_series": [{"series": a, "values": b} for a, b in series], "alert_rule_test": checks})

    # 1. Panne franche : 10 req/s, 100 % de 5xx pendant 15 minutes après 8 h normales.
    ok = f"0+600x{HEALTHY} {600*HEALTHY}x15"                       # 2xx : s'arrête au début de la panne
    bad = f"0x{HEALTHY} 600+600x15"                                # 5xx : prend le relais
    test("REST disponibilité : une panne franche déclenche la page rapide, pas encore la page lente, et ouvre un ticket",
         [(http(R, "2xx"), ok), (http(R, "5xx"), bad)],
         [alert("rest_availability", "Fast", True, f"{HEALTHY+6}m"), alert("rest_availability", "Medium", False, f"{HEALTHY+6}m"), alert("rest_availability", "Slow", True, f"{HEALTHY+6}m"),
          alert("rest_availability", "Medium", True, f"{HEALTHY+15}m")])

    # 2. Pic bref : une seule minute de panne.
    ok2 = f"0+600x{HEALTHY} {600*HEALTHY} {600*HEALTHY+600}+600x10"
    bad2 = f"0x{HEALTHY} 600x11"
    test("REST disponibilité : une minute de panne ne déclenche aucune alerte",
         [(http(R, "2xx"), ok2), (http(R, "5xx"), bad2)],
         [alert("rest_availability", s, False, f"{HEALTHY+4}m") for s in ("Fast", "Medium", "Slow")])

    # 3. Consommation lente : 1 % d'erreurs pendant 4 jours (taux de consommation 2 pour un SLO de 99,5 %).
    N = 4 * 1440
    test("REST disponibilité : 1 % d'erreurs pendant 4 jours ouvre un ticket mais ne réveille personne",
         [(http(R, "2xx"), f"0+594x{N}"), (http(R, "5xx"), f"0+6x{N}")],
         [alert("rest_availability", "Slow", True, f"{N}m"), alert("rest_availability", "Fast", False, f"{N}m"), alert("rest_availability", "Medium", False, f"{N}m")])

    # 4. Sans aucun trafic : le ratio n'existe pas, aucune alerte (la panne totale relève de ApiUnavailable).
    test("Sans trafic : aucune alerte de budget",
         [('up{job="api"}', "1x100")],
         [alert("rest_availability", s, False, "90m") for s in ("Fast", "Medium", "Slow")])

    # 5. Garde-fou de trafic : 3 requêtes par heure, toutes en échec : ratio 100 %, mais trop peu d'événements.
    test("REST disponibilité : à très faible trafic, 100 % d'échec ne déclenche pas de page (minimum de trafic)",
         [(http(R, "2xx"), "0x600"), (http(R, "5xx"), "0+1x600")],
         [alert("rest_availability", "Fast", False, "300m")])

    # 6. Latence REST : toutes les requêtes dépassent 500 ms pendant 15 minutes.
    EX = '!~'
    def lat(le, route=R): return f'chatisen_http_request_duration_seconds_bucket{{le="{le}",route="{route}"}}'
    cnt = f'chatisen_http_request_duration_seconds_count{{route="{R}"}}'
    test("REST latence : 15 minutes où tout dépasse 500 ms déclenchent la page rapide",
         [(lat("0.5"), f"0+600x{HEALTHY} {600*HEALTHY}x15"), (cnt, f"0+600x{HEALTHY+15}")],
         [alert("rest_latency", "Fast", True, f"{HEALTHY+15}m")])

    # 7. Messagerie : toutes les acquittements en erreur interne pendant 10 minutes (1 message par seconde).
    def msg(o): return f'chatisen_message_send_total{{outcome="{o}"}}'
    test("Messagerie disponibilité : 10 minutes d'erreurs internes déclenchent la page rapide",
         [(msg("ok"), f"0+60x{HEALTHY} {60*HEALTHY}x10"), (msg("server_error"), f"0x{HEALTHY} 60+60x10"), (msg("client_error"), "0x1000")],
         [alert("message_availability", "Fast", True, f"{HEALTHY+10}m")])

    # 8. Un refus attendu (validation, limite de débit) ne consomme pas le budget.
    test("Messagerie disponibilité : les refus attendus (client_error) ne consomment pas le budget",
         [(msg("ok"), f"0+60x{HEALTHY} {60*HEALTHY}x10"), (msg("server_error"), "0x1000"), (msg("client_error"), f"0x{HEALTHY} 60+60x10")],
         [alert("message_availability", s, False, f"{HEALTHY+10}m") for s in ("Fast", "Medium")])


    # 9. Fenêtre courte : après la fin de l'incident, la fenêtre longue reste haute pendant près d'une heure,
    #    mais l'alerte doit s'éteindre dès que la fenêtre courte est redevenue saine (c'est son rôle).
    ok9 = f"0+600x{HEALTHY} {600*HEALTHY}x15 {600*HEALTHY+600}+600x25"
    bad9 = f"0x{HEALTHY} 600+600x15 9000x25"
    test("REST disponibilité : l'alerte s'éteint dès la fin de l'incident, malgré la fenêtre longue encore haute (fenêtre courte)",
         [(http(R, "2xx"), ok9), (http(R, "5xx"), bad9)],
         [alert("rest_availability", "Fast", True, f"{HEALTHY+17}m"), alert("rest_availability", "Fast", False, f"{HEALTHY+25}m")])

    doc = {"rule_files": ["../slo.rules.yml"], "evaluation_interval": "1m", "tests": tests}
    header = """# Tests unitaires des règles SLO (promtool test rules, ADR-0026).
# FICHIER GÉNÉRÉ par infra/observability/slo/generate.py : ne pas le modifier ici.
    # Lancement : docker run --rm -v "$PWD/infra/observability:/etc/prometheus:ro" --entrypoint promtool \\
    #               prom/prometheus:v3.0.1 test rules /etc/prometheus/tests/slo.test.yml
    # Chaque scénario part de 8 h de fonctionnement normal (10 requêtes/s, 1 message/s), puis injecte l'incident.
    """
    header = "\n".join(line.strip() for line in header.split("\n"))
    return header + y(doc) + "\n"



if __name__ == "__main__":
    root = Path(__file__).resolve().parent.parent
    (root / "slo.rules.yml").write_text(rules(), encoding="utf-8")
    (root / "tests").mkdir(exist_ok=True)
    (root / "tests" / "slo.test.yml").write_text(tests_yaml(), encoding="utf-8")
    print("slo.rules.yml et tests/slo.test.yml générés", file=sys.stderr)
