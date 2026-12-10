#!/usr/bin/env python3
"""Réduit les journaux pino de l'API (stdin) à une ligne CSV par requête terminée, sans donnée personnelle.

Fastify écrit deux lignes par requête : « incoming request » (méthode, URL, IP) et « request completed »
(statut, durée), reliées par reqId. On ne garde que l'heure, la méthode, la route normalisée (identifiants
remplacés par :id, chaîne de requête retirée), le statut et la durée. Les avertissements et erreurs sortent avec
leur message, nettoyé des identifiants et adresses. Aucune IP, aucun identifiant ne sort.
"""
from __future__ import annotations

import csv
import json
import re
import sys
from datetime import datetime, timezone
from typing import Iterable, Iterator, TextIO

FIELDS = ["ts", "kind", "method", "route", "status", "duration_ms", "level", "message"]
UUID = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
EMAIL = re.compile(r"[^\s@]+@[^\s@]+")
IPV4 = re.compile(r"\b\d{1,3}(?:\.\d{1,3}){3}\b")
NUMBER_SEGMENT = re.compile(r"/\d+(?=/|$)")
MAX_PENDING = 50_000


def normalize_route(url: str) -> str:
    path = url.split("?", 1)[0].split("#", 1)[0] or "/"
    path = UUID.sub(":id", path)
    return NUMBER_SEGMENT.sub("/:n", path)


def scrub(message: str) -> str:
    message = UUID.sub(":id", EMAIL.sub(":email", IPV4.sub(":ip", message)))
    return message[:120]


def _iso(value: object) -> str:
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    return ""


def records(lines: Iterable[str]) -> Iterator[dict[str, object]]:
    pending: dict[str, tuple[str, str]] = {}
    for line in lines:
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        if not isinstance(entry, dict):
            continue
        req_id = str(entry.get("reqId", ""))
        req = entry.get("req")
        if isinstance(req, dict) and req_id:
            if len(pending) >= MAX_PENDING:
                pending.clear()
            pending[req_id] = (str(req.get("method", "")), normalize_route(str(req.get("url", ""))))
            continue
        res = entry.get("res")
        if isinstance(res, dict) and "responseTime" in entry:
            method, route = pending.pop(req_id, ("", ""))
            yield {"ts": _iso(entry.get("time")), "kind": "request", "method": method, "route": route,
                   "status": res.get("statusCode", ""), "duration_ms": round(float(entry["responseTime"]), 2),
                   "level": entry.get("level", ""), "message": ""}
            continue
        level = entry.get("level", 0)
        if isinstance(level, int) and level >= 40:
            yield {"ts": _iso(entry.get("time")), "kind": "log", "method": "", "route": "", "status": "",
                   "duration_ms": "", "level": level, "message": scrub(str(entry.get("msg", "")))}


def main(stdin: TextIO = sys.stdin, stdout: TextIO = sys.stdout) -> int:
    writer = csv.DictWriter(stdout, fieldnames=FIELDS)
    writer.writeheader()
    for row in records(stdin):
        writer.writerow(row)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
