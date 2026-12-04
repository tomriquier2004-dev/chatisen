#!/usr/bin/env python3
"""Analyse des données d'usage et d'exploitation de ChatISEN (issue #28).

Entrée : le dossier produit par scripts/usage/extract.sh (CSV pseudonymisés). Sortie : results.json et des
graphiques SVG. Bibliothèque standard seulement, pour tourner partout sans dépendance.
Les questions Q1 à Q5 sont celles de docs/reports/analyse-usage.md, écrites avant d'ouvrir les données.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Iterable, Sequence
from zoneinfo import ZoneInfo

PARIS = ZoneInfo("Europe/Paris")
TEST_KINDS = {"k6", "e2e", "test_autre", "manuel"}
WEEKDAYS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"]
# Fenêtres des tests de charge consignées dans docs/reports/charge-k6-2026-12-02.md (UTC).
LOAD_TEST_WINDOWS = [
    ("2026-12-02T10:15:00Z", "2026-12-02T10:40:00Z", "k6 rupture"),
    ("2026-12-02T12:11:00Z", "2026-12-02T12:18:00Z", "k6 classe de 40"),
]


# --------------------------------------------------------------------------------------------- lecture et nettoyage

def parse_ts(value: str | None) -> datetime | None:
    """Horodatage UTC de psql (« 2026-12-02 10:15:18.123 ») ou ISO-8601 ; None si vide ou illisible."""
    if not value:
        return None
    text = value.strip().replace("Z", "+00:00").replace(" ", "T", 1)
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed.astimezone(timezone.utc)


def read_csv(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def to_float(value: str | None) -> float | None:
    try:
        number = float(value) if value not in (None, "") else None
    except ValueError:
        return None
    return number if number is not None and math.isfinite(number) else None


@dataclass
class Dataset:
    users: list[dict[str, str]]
    sessions: list[dict[str, str]]
    conversations: list[dict[str, str]]
    members: list[dict[str, str]]
    messages: list[dict[str, str]]
    calls: list[dict[str, str]]
    quality: list[dict[str, str]]
    requests: list[dict[str, str]]
    prometheus: dict | None
    cleaning: dict[str, int]


def load(folder: Path) -> Dataset:
    cleaning: Counter[str] = Counter()

    def keep(rows: list[dict[str, str]], name: str, *ts_fields: str) -> list[dict[str, str]]:
        kept = []
        for row in rows:
            if any(parse_ts(row.get(field)) is None for field in ts_fields):
                cleaning[f"{name}: horodatage illisible"] += 1
                continue
            kept.append(row)
        return kept

    users = keep(read_csv(folder / "users.csv"), "users", "created_at")
    duplicated = len(users) - len({u["user_key"] for u in users})
    if duplicated:
        cleaning["users: doublons"] += duplicated
    messages = keep(read_csv(folder / "messages.csv"), "messages", "created_at")
    seen: set[tuple[str, str]] = set()
    unique_messages = []
    for row in messages:
        key = (row["conv_key"], row["seq"])
        if key in seen:
            cleaning["messages: doublon (conversation, seq)"] += 1
            continue
        seen.add(key)
        unique_messages.append(row)
    requests = [r for r in read_csv(folder / "api_requests.csv") if parse_ts(r.get("ts"))]
    prometheus_path = folder / "prometheus_up_api.json"
    prometheus = json.loads(prometheus_path.read_text(encoding="utf-8")) if prometheus_path.exists() else None
    return Dataset(
        users=users,
        sessions=keep(read_csv(folder / "sessions.csv"), "sessions", "created_at"),
        conversations=keep(read_csv(folder / "conversations.csv"), "conversations", "created_at"),
        members=read_csv(folder / "members.csv"),
        messages=unique_messages,
        calls=keep(read_csv(folder / "calls.csv"), "calls", "started_at"),
        quality=keep(read_csv(folder / "quality.csv"), "quality", "ts"),
        requests=requests,
        prometheus=prometheus,
        cleaning=dict(cleaning),
    )


# --------------------------------------------------------------------------------------------- statistiques

def quantile(values: Sequence[float], q: float) -> float | None:
    """Quantile par rang le plus proche (pas d'interpolation), None sur une série vide."""
    if not values:
        return None
    ordered = sorted(values)
    rank = max(1, math.ceil(q * len(ordered)))
    return ordered[rank - 1]


def summary(values: Sequence[float]) -> dict[str, float | int | None]:
    return {"n": len(values), "p50": quantile(values, 0.5), "p95": quantile(values, 0.95),
            "p99": quantile(values, 0.99), "max": max(values) if values else None}


def share(part: int, total: int) -> float | None:
    return round(100 * part / total, 1) if total else None


def group_label(kind: str) -> str:
    return "test" if kind in TEST_KINDS else "humain"


def paris(ts: datetime) -> datetime:
    return ts.astimezone(PARIS)


# --------------------------------------------------------------------------------------------- questions

def q1_cleaning(data: Dataset, user_kind: dict[str, str], conv_group: dict[str, str]) -> dict:
    """Q1 : quelle part de l'activité enregistrée vient de comptes de test automatisés ?"""
    users_by_kind = Counter(user_kind.values())
    messages_by_group = Counter(group_label(user_kind.get(m["sender_key"], "inconnu")) for m in data.messages)
    families = {s["family_key"]: s["user_key"] for s in data.sessions}
    logins_by_group = Counter(group_label(user_kind.get(u, "inconnu")) for u in families.values())
    convs_by_group = Counter(conv_group.values())
    calls_by_group = Counter(group_label(user_kind.get(c["initiator_key"], "inconnu")) for c in data.calls)
    total_messages = len(data.messages)
    per_day: dict[str, Counter[str]] = defaultdict(Counter)
    for m in data.messages:
        day = paris(parse_ts(m["created_at"])).date().isoformat()  # type: ignore[arg-type]
        per_day[day][group_label(user_kind.get(m["sender_key"], "inconnu"))] += 1
    return {
        "messages_per_day_paris": {d: dict(per_day[d]) for d in sorted(per_day)},
        "users_by_kind": dict(users_by_kind),
        "users_total": len(user_kind),
        "users_test_pct": share(sum(n for k, n in users_by_kind.items() if k in TEST_KINDS), len(user_kind)),
        "messages_by_group": dict(messages_by_group),
        "messages_test_pct": share(messages_by_group.get("test", 0), total_messages),
        "logins_by_group": dict(logins_by_group),
        "conversations_by_group": dict(convs_by_group),
        "calls_by_group": dict(calls_by_group),
        "cleaning": data.cleaning,
    }


def q2_messaging(data: Dataset, user_kind: dict[str, str], conv_type: dict[str, str]) -> dict:
    """Q2 : quand et où les humains écrivent-ils ?"""
    human = [m for m in data.messages if group_label(user_kind.get(m["sender_key"], "inconnu")) == "humain"]
    per_day: Counter[str] = Counter()
    per_hour: Counter[int] = Counter()
    per_weekday: Counter[str] = Counter()
    per_conv: Counter[str] = Counter()
    per_sender: Counter[str] = Counter()
    by_type: Counter[str] = Counter()
    lengths: list[float] = []
    for m in human:
        local = paris(parse_ts(m["created_at"]))  # type: ignore[arg-type]
        per_day[local.date().isoformat()] += 1
        per_hour[local.hour] += 1
        per_weekday[WEEKDAYS[local.weekday()]] += 1
        per_conv[m["conv_key"]] += 1
        per_sender[m["sender_key"]] += 1
        by_type[conv_type.get(m["conv_key"], "inconnu")] += 1
        if (length := to_float(m.get("body_chars"))) is not None:
            lengths.append(length)
    counts = sorted(per_conv.values(), reverse=True)
    top_n = max(1, math.ceil(0.2 * len(counts))) if counts else 0
    busiest_hours = sorted(per_hour.items(), key=lambda kv: (-kv[1], kv[0]))[:3]
    return {
        "messages": len(human),
        "active_senders": len(per_sender),
        "conversations_with_messages": len(per_conv),
        "by_conversation_type": dict(by_type),
        "per_day_paris": dict(sorted(per_day.items())),
        "per_hour_paris": {h: per_hour.get(h, 0) for h in range(24)},
        "per_weekday": {d: per_weekday.get(d, 0) for d in WEEKDAYS},
        "busiest_hours_paris": busiest_hours,
        "top20pct_conversations_share_pct": share(sum(counts[:top_n]), len(human)),
        "messages_per_sender": summary([float(v) for v in per_sender.values()]),
        "body_chars": summary(lengths),
    }


def q3_engagement(data: Dataset, user_kind: dict[str, str], user_auth: dict[str, str]) -> dict:
    """Q3 : les comptes humains reviennent-ils, et comment vivent leurs sessions ?"""
    humans = {u for u, k in user_kind.items() if group_label(k) == "humain"}
    active_days: dict[str, set[str]] = defaultdict(set)
    for m in data.messages:
        if m["sender_key"] in humans:
            active_days[m["sender_key"]].add(paris(parse_ts(m["created_at"])).date().isoformat())  # type: ignore[arg-type]
    families: dict[str, list[dict[str, str]]] = defaultdict(list)
    for s in data.sessions:
        if s["user_key"] in humans:
            active_days[s["user_key"]].add(paris(parse_ts(s["created_at"])).date().isoformat())  # type: ignore[arg-type]
            families[s["family_key"]].append(s)
    days = [len(active_days.get(u, set())) for u in humans]
    logins_per_user = Counter(rows[0]["user_key"] for rows in families.values())
    refreshes = [len(rows) - 1 for rows in families.values()]
    revoked_families = sum(1 for rows in families.values() if all(parse_ts(r.get("revoked_at")) for r in rows))
    unread = []
    for member in data.members:
        if member["user_key"] in humans:
            last_seq = to_float(member.get("conv_last_seq"))
            read = to_float(member.get("last_read_seq"))
            if last_seq is not None and read is not None:
                unread.append(max(0.0, last_seq - read))
    return {
        "human_accounts": len(humans),
        "auth_methods": dict(Counter(user_auth[u] for u in humans)),
        "accounts_never_active": sum(1 for d in days if d == 0),
        "accounts_active_2_days_or_more": sum(1 for d in days if d >= 2),
        "return_rate_pct": share(sum(1 for d in days if d >= 2), len(humans)),
        "active_days_per_account": summary([float(d) for d in days]),
        "logins_total": len(families),
        "logins_per_account": summary([float(logins_per_user.get(u, 0)) for u in humans]),
        "refreshes_per_login": summary([float(r) for r in refreshes]),
        "logins_fully_revoked_pct": share(revoked_families, len(families)),
        "memberships": len(unread),
        "memberships_fully_read_pct": share(sum(1 for u in unread if u == 0), len(unread)),
        "unread_per_membership": summary(unread),
    }


def q4_calls(data: Dataset, user_kind: dict[str, str]) -> dict:
    """Q4 : comment les appels sont-ils utilisés, aboutissent-ils, et avec quelle qualité ?"""
    result: dict[str, dict] = {}
    for group in ("humain", "test"):
        calls = [c for c in data.calls if group_label(user_kind.get(c["initiator_key"], "inconnu")) == group]
        durations = []
        for c in calls:
            started, ended = parse_ts(c["started_at"]), parse_ts(c.get("ended_at"))
            if started and ended and int(c.get("participants") or 0) >= 2:
                durations.append((ended - started).total_seconds())
        keys = {c["call_key"] for c in calls}
        samples = [q for q in data.quality if q["call_key"] in keys]
        last_candidate: dict[str, tuple[datetime, str]] = {}
        for q in samples:
            ts = parse_ts(q["ts"])
            if ts and (q["call_key"] not in last_candidate or ts > last_candidate[q["call_key"]][0]):
                last_candidate[q["call_key"]] = (ts, q["candidate_type"])
        quality = {}
        for metric in ("rtt_ms", "jitter_ms", "packet_loss_pct", "bitrate_kbps"):
            quality[metric] = summary([v for q in samples if (v := to_float(q.get(metric))) is not None])
        result[group] = {
            "calls": len(calls),
            "by_media": dict(Counter(c["media"] for c in calls)),
            "by_end_reason": dict(Counter(c.get("end_reason") or "en_cours" for c in calls)),
            "answered_pct": share(sum(1 for c in calls if int(c.get("participants") or 0) >= 2), len(calls)),
            "answered_duration_s": summary(durations),
            "quality_samples": len(samples),
            "calls_with_samples": len(last_candidate),
            "final_candidate_type": dict(Counter(kind for _, kind in last_candidate.values())),
            "quality": quality,
        }
    return result


def in_load_test(ts: datetime) -> str | None:
    for start, end, label in LOAD_TEST_WINDOWS:
        if parse_ts(start) <= ts <= parse_ts(end):  # type: ignore[operator]
            return label
    return None


def q5_operations(data: Dataset) -> dict:
    """Q5 : quelles erreurs et quelles latences en exploitation, et d'où viennent les pics ?"""
    requests = [r for r in data.requests if r.get("kind") == "request"]
    logs = [r for r in data.requests if r.get("kind") == "log"]
    status = Counter((r.get("status") or "?")[:1] + "xx" for r in requests)
    per_hour: Counter[str] = Counter()
    per_route: dict[str, list[float]] = defaultdict(list)
    outside_tests: list[float] = []
    for r in requests:
        ts = parse_ts(r["ts"])
        assert ts is not None
        per_hour[ts.strftime("%Y-%m-%dT%H:00Z")] += 1
        duration = to_float(r.get("duration_ms"))
        if duration is None:
            continue
        per_route[f'{r.get("method")} {r.get("route")}'].append(duration)
        if not in_load_test(ts):
            outside_tests.append(duration)
    top_routes = sorted(per_route.items(), key=lambda kv: -len(kv[1]))[:12]
    peaks = sorted(per_hour.items(), key=lambda kv: -kv[1])[:5]
    availability = None
    if data.prometheus and data.prometheus.get("status") == "success":
        points = [(float(t), float(v)) for series in data.prometheus["data"]["result"] for t, v in series["values"]]
        values = [v for _, v in points]
        span = int((max(t for t, _ in points) - min(t for t, _ in points)) / 3600) + 1 if points else 0
        availability = {"hours_with_data": len(values), "hours_in_span": span,
                        "mean_up_pct": round(100 * sum(values) / len(values), 2) if values else None,
                        "hours_below_99pct": sum(1 for v in values if v < 0.99)}
    first = min((parse_ts(r["ts"]) for r in data.requests), default=None)
    last = max((parse_ts(r["ts"]) for r in data.requests), default=None)
    return {
        "log_window_utc": [first.isoformat() if first else None, last.isoformat() if last else None],
        "requests": len(requests),
        "by_status_class": dict(status),
        "status_429": sum(1 for r in requests if r.get("status") == "429"),
        "status_5xx_pct": share(sum(1 for r in requests if (r.get("status") or "").startswith("5")), len(requests)),
        "requests_in_load_tests_pct": share(sum(1 for r in requests if in_load_test(parse_ts(r["ts"]))), len(requests)),  # type: ignore[arg-type]
        "latency_ms_outside_load_tests": summary(outside_tests),
        "latency_ms_by_route": {route: summary(values) for route, values in top_routes},
        "peak_hours_utc": [{"hour": h, "requests": n, "load_test": in_load_test(parse_ts(h.replace("Z", ":00Z")))} for h, n in peaks],  # type: ignore[arg-type]
        "per_hour_utc": dict(sorted(per_hour.items())),
        "warnings_by_message": dict(Counter(r.get("message", "") for r in logs).most_common(10)),
        "prometheus_api_availability": availability,
    }


# --------------------------------------------------------------------------------------------- graphiques SVG

def bar_chart(title: str, labels: Sequence[str], series: dict[str, Sequence[float]], path: Path, *, unit: str = "") -> None:
    """Histogramme SVG empilé, lisible sur fond clair comme sombre (GitHub affiche les SVG du dépôt)."""
    colors = ["#2f6fdb", "#e08a1e", "#3a9d5d"]
    width, height, left, bottom, top = 760, 300, 52, 56, 34
    plot_w, plot_h = width - left - 16, height - top - bottom
    totals = [sum(values[i] for values in series.values()) for i in range(len(labels))]
    tick_step = max(1, math.ceil(max(totals, default=0) / 4))  # graduations entières : petits effectifs
    peak = tick_step * 4
    step = plot_w / max(1, len(labels))
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" font-family="sans-serif" font-size="11">',
           f'<rect width="{width}" height="{height}" fill="#ffffff"/>',
           f'<text x="{left}" y="20" font-size="14" font-weight="bold" fill="#1f2328">{escape(title)}</text>']
    for tick in range(5):
        value = tick_step * tick
        y = top + plot_h - plot_h * tick / 4
        out.append(f'<line x1="{left}" x2="{width - 16}" y1="{y:.1f}" y2="{y:.1f}" stroke="#d0d7de" stroke-width="0.6"/>')
        out.append(f'<text x="{left - 6}" y="{y + 4:.1f}" text-anchor="end" fill="#57606a">{value:.0f}{unit}</text>')
    label_every = max(1, math.ceil(len(labels) / 24))
    for i, label in enumerate(labels):
        y = top + plot_h
        for color, values in zip(colors, series.values()):
            bar_h = plot_h * values[i] / peak
            y -= bar_h
            out.append(f'<rect x="{left + i * step + 1:.1f}" y="{y:.1f}" width="{max(1.0, step - 2):.1f}" height="{bar_h:.1f}" fill="{color}"/>')
        if i % label_every == 0:
            x = left + i * step + step / 2
            out.append(f'<text x="{x:.1f}" y="{top + plot_h + 14}" text-anchor="end" transform="rotate(-40 {x:.1f} {top + plot_h + 14})" fill="#57606a">{escape(label)}</text>')
    for j, (name, color) in enumerate(zip(series, colors)):
        out.append(f'<rect x="{width - 180 + j * 85}" y="10" width="10" height="10" fill="{color}"/>')
        out.append(f'<text x="{width - 166 + j * 85}" y="19" fill="#1f2328">{escape(name)}</text>')
    out.append("</svg>")
    path.write_text("\n".join(out) + "\n", encoding="utf-8")


def escape(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def charts(results: dict, folder: Path) -> list[str]:
    """Graphiques tirés de results.json seul : on peut les refaire sans les données brutes."""
    folder.mkdir(parents=True, exist_ok=True)
    written = []
    per_day = results["q1"]["messages_per_day_paris"]
    if per_day:
        first, last = date.fromisoformat(min(per_day)), date.fromisoformat(max(per_day))
        days = [(first + timedelta(days=i)).isoformat() for i in range((last - first).days + 1)]  # jours sans message à 0
        per_day = {d: per_day.get(d, {}) for d in days}
        bar_chart("Messages par jour (heure de Paris)", days,
                  {"humain": [per_day[d].get("humain", 0) for d in days], "test": [per_day[d].get("test", 0) for d in days]},
                  folder / "messages-par-jour.svg")
        written.append("messages-par-jour.svg")
    hours = results["q2"]["per_hour_paris"]
    if any(hours.values()):
        bar_chart("Messages humains par heure de la journée (Paris)", [f"{h}h" for h in hours],
                  {"humain": list(hours.values())}, folder / "messages-par-heure.svg")
        written.append("messages-par-heure.svg")
    per_hour = results["q5"]["per_hour_utc"]
    if per_hour:
        labels = list(per_hour)
        test = [per_hour[h] if in_load_test(parse_ts(h.replace("Z", ":00Z"))) else 0 for h in labels]  # type: ignore[arg-type]
        bar_chart("Requêtes HTTP de l'API par heure (UTC)", [h[5:13].replace("T", " ") + "h" for h in labels],
                  {"hors test de charge": [per_hour[h] - t for h, t in zip(labels, test)], "test de charge": test},
                  folder / "requetes-par-heure.svg")
        written.append("requetes-par-heure.svg")
    return written


# --------------------------------------------------------------------------------------------- point d'entrée

def analyze(folder: Path) -> tuple[Dataset, dict]:
    data = load(folder)
    user_kind = {u["user_key"]: u["kind"] for u in data.users}
    user_auth = {u["user_key"]: u["auth"] for u in data.users}
    conv_type = {c["conv_key"]: c["type"] for c in data.conversations}
    conv_last_seq = {c["conv_key"]: c["last_seq"] for c in data.conversations}
    for member in data.members:
        member["conv_last_seq"] = conv_last_seq.get(member["conv_key"], "")
    members_by_conv: dict[str, set[str]] = defaultdict(set)
    for member in data.members:
        members_by_conv[member["conv_key"]].add(group_label(user_kind.get(member["user_key"], "inconnu")))
    conv_group = {c: (next(iter(g)) if len(g) == 1 else "mixte") for c, g in members_by_conv.items()}
    results = {
        "q1": q1_cleaning(data, user_kind, conv_group),
        "q2": q2_messaging(data, user_kind, conv_type),
        "q3": q3_engagement(data, user_kind, user_auth),
        "q4": q4_calls(data, user_kind),
        "q5": q5_operations(data),
    }
    extracted = folder / "extracted_at.txt"
    results["extracted_at"] = extracted.read_text(encoding="utf-8").strip() if extracted.exists() else None
    return data, results


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, nargs="?", help="dossier produit par scripts/usage/extract.sh")
    parser.add_argument("--output", type=Path, help="results.json (stdout par défaut)")
    parser.add_argument("--charts", type=Path, help="dossier où écrire les graphiques SVG")
    parser.add_argument("--from-results", type=Path, help="refaire les graphiques depuis un results.json existant")
    args = parser.parse_args(list(argv) if argv is not None else None)
    if args.from_results:
        results = json.loads(args.from_results.read_text(encoding="utf-8"))
    elif args.folder:
        _, results = analyze(args.folder)
    else:
        parser.error("indiquer le dossier d'extraction ou --from-results")
    if args.charts:
        results["charts"] = charts(results, args.charts)
    text = json.dumps(results, ensure_ascii=False, indent=2, default=str)
    if args.output:
        args.output.write_text(text + "\n", encoding="utf-8")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
