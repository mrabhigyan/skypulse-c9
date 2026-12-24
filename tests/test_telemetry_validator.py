"""Unit tests for SkyPulse C9 multi-station offline booth validator."""

from __future__ import annotations

import unittest

from tools.booth_telemetry_validator import (
    format_markdown_report,
    validate_and_merge_snapshots,
)


class BoothTelemetryValidatorTests(unittest.TestCase):
    def test_merges_multi_station_leaderboards_and_flags_macro_or_seed_anomalies(self) -> None:
        station_one = {
            "schemaVersion": 1,
            "boothName": "C9 BOOTH LAPTOP #1",
            "totalSessionsPlayed": 42,
            "leaderboard": [
                {
                    "id": "pace-1",
                    "callsign": "C9-OXY-SIM",
                    "score": 14850,
                    "skyRating": 8240,
                    "tierLabel": "C9 PRO TIER",
                    "medianReactionMs": 188,
                    "accuracyPct": 91,
                    "peakCombo": 34,
                    "modeId": "combine_75",
                    "seed": "C9-GDC27",
                    "isPacesetter": True,
                },
                {
                    "id": "fan-a1",
                    "callsign": "ABHI-C9",
                    "score": 17920,
                    "skyRating": 8840,
                    "tierLabel": "C9 PRO TIER",
                    "medianReactionMs": 181,
                    "accuracyPct": 92,
                    "peakCombo": 39,
                    "modeId": "combine_75",
                    "seed": "C9-GDC27",
                    "isPacesetter": False,
                },
                {
                    "id": "macro-bot",
                    "callsign": "MACRO99",
                    "score": 29000,
                    "skyRating": 9999,
                    "tierLabel": "C9 PRO TIER",
                    "medianReactionMs": 32,
                    "accuracyPct": 100,
                    "peakCombo": 80,
                    "modeId": "combine_75",
                    "seed": "C9-GDC27",
                    "isPacesetter": False,
                },
            ],
        }

        station_two = {
            "schemaVersion": 1,
            "boothName": "C9 BOOTH LAPTOP #2",
            "totalSessionsPlayed": 38,
            "leaderboard": [
                {
                    "id": "fan-b1",
                    "callsign": "SKY-VAL",
                    "score": 15410,
                    "skyRating": 7910,
                    "tierLabel": "C9 PRO TIER",
                    "medianReactionMs": 193,
                    "accuracyPct": 89,
                    "peakCombo": 31,
                    "modeId": "combine_75",
                    "seed": "C9-GDC27",
                    "isPacesetter": False,
                },
                {
                    "id": "wrong-seed",
                    "callsign": "DRIFT01",
                    "score": 16100,
                    "skyRating": 8010,
                    "tierLabel": "C9 PRO TIER",
                    "medianReactionMs": 190,
                    "accuracyPct": 90,
                    "peakCombo": 33,
                    "modeId": "combine_75",
                    "seed": "CUSTOM-SEED",
                    "isPacesetter": False,
                },
            ],
        }

        report = validate_and_merge_snapshots(
            [station_one, station_two],
            include_pacesetters=False,
            enforced_seed="C9-GDC27",
        )

        self.assertEqual(report.stations_audited, 2)
        self.assertEqual(report.total_sessions_played, 80)
        self.assertEqual(report.valid_fan_entries, 2)
        self.assertEqual(len(report.flagged_anomalies), 2)
        self.assertEqual(report.merged_podium[0].callsign, "ABHI-C9")
        self.assertEqual(report.merged_podium[1].callsign, "SKY-VAL")

        markdown = format_markdown_report(report)
        self.assertIn("`ABHI-C9`", markdown)
        self.assertIn("macro threshold", markdown)


if __name__ == "__main__":
    unittest.main()
