import csv
import io
import json
import tempfile
import unittest
from pathlib import Path

from analyze_usage import analyze, charts, quantile
from usage.filter_api_logs import main as filter_logs, normalize_route


def write(folder: Path, name: str, rows: list[dict]) -> None:
    with (folder / f"{name}.csv").open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


class UsageAnalysisTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        folder = self.folder = Path(self.temp.name)
        write(folder, "users", [
            {"user_key": "h1", "kind": "humain", "auth": "mot_de_passe", "created_at": "2026-11-30 09:00:00"},
            {"user_key": "h2", "kind": "humain", "auth": "microsoft", "created_at": "2026-11-30 09:05:00"},
            {"user_key": "k1", "kind": "k6", "auth": "mot_de_passe", "created_at": "2026-12-02 10:15:00"},
        ])
        write(folder, "sessions", [
            {"user_key": "h1", "family_key": "f1", "created_at": "2026-11-30 09:00:00", "expires_at": "2026-12-07 09:00:00", "revoked_at": "2026-11-30 09:10:00"},
            {"user_key": "h1", "family_key": "f1", "created_at": "2026-11-30 09:10:00", "expires_at": "2026-12-07 09:10:00", "revoked_at": ""},
            {"user_key": "h1", "family_key": "f2", "created_at": "2026-12-01 14:00:00", "expires_at": "2026-12-08 14:00:00", "revoked_at": ""},
            {"user_key": "k1", "family_key": "f3", "created_at": "2026-12-02 10:15:00", "expires_at": "2026-12-09 10:15:00", "revoked_at": ""},
        ])
        write(folder, "conversations", [
            {"conv_key": "c1", "type": "private", "last_seq": "3", "members": "2", "created_at": "2026-11-30 09:06:00"},
            {"conv_key": "c2", "type": "group", "last_seq": "1", "members": "1", "created_at": "2026-12-02 10:16:00"},
        ])
        write(folder, "members", [
            {"conv_key": "c1", "user_key": "h1", "role": "member", "last_read_seq": "3", "joined_at": "2026-11-30 09:06:00"},
            {"conv_key": "c1", "user_key": "h2", "role": "member", "last_read_seq": "1", "joined_at": "2026-11-30 09:06:00"},
            {"conv_key": "c2", "user_key": "k1", "role": "owner", "last_read_seq": "1", "joined_at": "2026-12-02 10:16:00"},
        ])
        write(folder, "messages", [
            {"conv_key": "c1", "sender_key": "h1", "seq": "1", "body_chars": "5", "created_at": "2026-11-30 09:07:00"},
            {"conv_key": "c1", "sender_key": "h2", "seq": "2", "body_chars": "12", "created_at": "2026-11-30 09:08:00"},
            {"conv_key": "c1", "sender_key": "h2", "seq": "2", "body_chars": "12", "created_at": "2026-11-30 09:08:00"},
            {"conv_key": "c1", "sender_key": "h1", "seq": "3", "body_chars": "40", "created_at": "2026-12-01 14:01:00"},
            {"conv_key": "c2", "sender_key": "k1", "seq": "1", "body_chars": "9", "created_at": "2026-12-02 10:17:00"},
            {"conv_key": "c2", "sender_key": "k1", "seq": "9", "body_chars": "9", "created_at": "pas une date"},
        ])
        write(folder, "calls", [
            {"call_key": "a1", "conv_key": "c1", "media": "video", "initiator_key": "h1", "started_at": "2026-11-30 09:20:00", "ended_at": "2026-11-30 09:22:00", "end_reason": "hangup", "participants": "2"},
            {"call_key": "a2", "conv_key": "c1", "media": "audio", "initiator_key": "h2", "started_at": "2026-11-30 09:30:00", "ended_at": "2026-11-30 09:30:30", "end_reason": "missed", "participants": "1"},
        ])
        write(folder, "quality", [
            {"call_key": "a1", "user_key": "h1", "ts": "2026-11-30 09:20:30", "rtt_ms": "40", "jitter_ms": "3", "packet_loss_pct": "0", "bitrate_kbps": "900", "candidate_type": "host"},
            {"call_key": "a1", "user_key": "h1", "ts": "2026-11-30 09:21:30", "rtt_ms": "80", "jitter_ms": "5", "packet_loss_pct": "1", "bitrate_kbps": "800", "candidate_type": "relay"},
        ])
        write(folder, "api_requests", [
            {"ts": "2026-12-02T10:20:00.000Z", "kind": "request", "method": "GET", "route": "/api/v1/conversations", "status": "200", "duration_ms": "30", "level": "30", "message": ""},
            {"ts": "2026-12-02T11:00:00.000Z", "kind": "request", "method": "POST", "route": "/api/v1/auth/login", "status": "429", "duration_ms": "2", "level": "30", "message": ""},
            {"ts": "2026-12-02T11:00:01.000Z", "kind": "request", "method": "GET", "route": "/api/v1/conversations", "status": "500", "duration_ms": "90", "level": "50", "message": ""},
            {"ts": "2026-12-02T11:00:02.000Z", "kind": "log", "method": "", "route": "", "status": "", "duration_ms": "", "level": "40", "message": "refresh token reuse detected"},
        ])
        (folder / "prometheus_up_api.json").write_text(json.dumps({"status": "success", "data": {"result": [
            {"metric": {}, "values": [[1764500000, "1"], [1764503600, "0.5"], [1764510800, "1"]]}]}}), encoding="utf-8")
        _, self.results = analyze(folder)

    def test_separates_test_accounts_and_cleans_rows(self):
        q1 = self.results["q1"]
        self.assertEqual(q1["users_by_kind"], {"humain": 2, "k6": 1})
        self.assertEqual(q1["messages_by_group"], {"humain": 3, "test": 1})
        self.assertEqual(q1["cleaning"], {"messages: horodatage illisible": 1, "messages: doublon (conversation, seq)": 1})
        self.assertEqual(q1["conversations_by_group"], {"humain": 1, "test": 1})

    def test_messaging_uses_paris_time_and_human_messages_only(self):
        q2 = self.results["q2"]
        self.assertEqual(q2["messages"], 3)
        self.assertEqual(q2["per_hour_paris"][10], 2)  # 09:07 et 09:08 UTC = 10 h à Paris
        self.assertEqual(q2["by_conversation_type"], {"private": 3})
        self.assertEqual(q2["body_chars"]["max"], 40.0)

    def test_engagement_counts_return_days_logins_and_unread(self):
        q3 = self.results["q3"]
        self.assertEqual(q3["human_accounts"], 2)
        self.assertEqual(q3["accounts_active_2_days_or_more"], 1)
        self.assertEqual(q3["logins_total"], 2)
        self.assertEqual(q3["refreshes_per_login"]["max"], 1.0)
        self.assertEqual(q3["memberships_fully_read_pct"], 50.0)
        self.assertEqual(q3["auth_methods"], {"mot_de_passe": 1, "microsoft": 1})

    def test_calls_answered_duration_and_final_candidate(self):
        human = self.results["q4"]["humain"]
        self.assertEqual(human["calls"], 2)
        self.assertEqual(human["answered_pct"], 50.0)
        self.assertEqual(human["answered_duration_s"]["p50"], 120.0)
        self.assertEqual(human["final_candidate_type"], {"relay": 1})
        self.assertEqual(human["quality"]["rtt_ms"]["max"], 80.0)

    def test_operations_flag_load_tests_errors_and_availability(self):
        q5 = self.results["q5"]
        self.assertEqual(q5["requests"], 3)
        self.assertEqual(q5["status_429"], 1)
        self.assertEqual(q5["requests_in_load_tests_pct"], 33.3)
        self.assertEqual(q5["latency_ms_outside_load_tests"]["n"], 2)
        self.assertEqual(q5["warnings_by_message"], {"refresh token reuse detected": 1})
        availability = q5["prometheus_api_availability"]
        self.assertEqual((availability["hours_with_data"], availability["hours_in_span"]), (3, 4))
        self.assertEqual(availability["hours_below_99pct"], 1)

    def test_charts_are_rebuilt_from_results_json(self):
        results = json.loads(json.dumps(self.results, default=str))
        written = charts(results, self.folder / "charts")
        self.assertEqual(written, ["messages-par-jour.svg", "messages-par-heure.svg", "requetes-par-heure.svg"])
        self.assertTrue((self.folder / "charts" / "messages-par-jour.svg").read_text(encoding="utf-8").startswith("<svg"))

    def test_quantile_is_nearest_rank(self):
        self.assertEqual(quantile([1, 2, 3, 4], 0.5), 2)
        self.assertEqual(quantile([1, 2, 3, 4], 0.95), 4)
        self.assertIsNone(quantile([], 0.5))


class LogFilterTests(unittest.TestCase):
    def test_keeps_route_status_and_duration_without_personal_data(self):
        lines = "\n".join([
            json.dumps({"level": 30, "time": 1764669600000, "reqId": "req-1", "req": {"method": "GET", "url": "/api/v1/conversations/3f1c2b1e-1111-4222-8333-444455556666/messages?before=3", "remoteAddress": "203.0.113.9"}, "msg": "incoming request"}),
            json.dumps({"level": 30, "time": 1764669600050, "reqId": "req-1", "res": {"statusCode": 200}, "responseTime": 12.345, "msg": "request completed"}),
            json.dumps({"level": 40, "time": 1764669601000, "msg": "login failed for alice@example.org from 203.0.113.9"}),
            "pas du json",
        ])
        out = io.StringIO()
        filter_logs(io.StringIO(lines), out)
        text = out.getvalue()
        self.assertNotIn("203.0.113.9", text)
        self.assertNotIn("alice@", text)
        self.assertNotIn("3f1c2b1e", text)
        rows = list(csv.DictReader(io.StringIO(text)))
        self.assertEqual(rows[0]["route"], "/api/v1/conversations/:id/messages")
        self.assertEqual((rows[0]["status"], rows[0]["duration_ms"]), ("200", "12.35"))
        self.assertEqual(rows[1]["message"], "login failed for :email from :ip")

    def test_normalize_route_replaces_numbers_and_drops_query(self):
        self.assertEqual(normalize_route("/socket.io/?EIO=4&transport=polling"), "/socket.io/")
        self.assertEqual(normalize_route("/api/v1/items/42/x"), "/api/v1/items/:n/x")


if __name__ == "__main__":
    unittest.main()
