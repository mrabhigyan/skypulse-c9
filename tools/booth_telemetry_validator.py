"""SkyPulse C9 — Offline Multi-Station Booth Leaderboard Merger & Anti-Cheat Validator.

Allows Cloud9 event booth staff running multiple air-gapped kiosk stations (e.g., 3 laptops
at DreamHack, VCT, or GDC without venue Wi-Fi) to validate exported JSON snapshots, screen
for hardware-macro reaction anomalies, merge Top-10 tournament podiums across stations, and
emit a Markdown Day-End Event Summary Report.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

MIN_HUMAN_REACTION_MS = 90
MAX_VALID_SCORE = 600_000


@dataclass(frozen=True)
class LeaderboardEntry:
    """Normalized fan combine entry from an offline SkyPulse C9 booth kiosk."""

    entry_id: str
    callsign: str
    score: int
    sky_rating: int
    tier_label: str
    median_reaction_ms: int
    accuracy_pct: int
    peak_combo: int
    mode_id: str
    seed: str
    is_pacesetter: bool
    station_name: str


@dataclass(frozen=True)
class ValidationReport:
    """Summary of multi-station offline booth validation and merged podium rankings."""

    stations_audited: int
    total_sessions_played: int
    valid_fan_entries: int
    flagged_anomalies: list[str]
    merged_podium: list[LeaderboardEntry]


def validate_and_merge_snapshots(
    snapshots: list[dict[str, Any]],
    *,
    include_pacesetters: bool = False,
    enforced_seed: str | None = None,
    top_limit: int = 10,
) -> ValidationReport:
    """Validate one or more exported kiosk JSON snapshots and compute merged podium."""
    anomalies: list[str] = []
    valid_entries: list[LeaderboardEntry] = []
    total_sessions = 0

    for idx, snap in enumerate(snapshots, start=1):
        station_label = str(snap.get("boothName") or f"BOOTH-STATION-{idx}").strip()
        if snap.get("schemaVersion") != 1:
            anomalies.append(f"[{station_label}] Unsupported schemaVersion: {snap.get('schemaVersion')!r}")
            continue

        sessions = int(snap.get("totalSessionsPlayed") or 0)
        if sessions < 0:
            anomalies.append(f"[{station_label}] Negative session count: {sessions}")
        else:
            total_sessions += sessions

        raw_board = snap.get("leaderboard")
        if not isinstance(raw_board, list):
            anomalies.append(f"[{station_label}] Malformed leaderboard array")
            continue

        for item in raw_board:
            if not isinstance(item, dict):
                continue
            is_pace = bool(item.get("isPacesetter", False))
            if is_pace and not include_pacesetters:
                continue

            callsign = str(item.get("callsign") or "UNKNOWN").strip().upper()[:12]
            score = int(item.get("score") or 0)
            sky_rating = int(item.get("skyRating") or 0)
            reaction_ms = int(item.get("medianReactionMs") or 0)
            accuracy_pct = int(item.get("accuracyPct") or 0)
            peak_combo = int(item.get("peakCombo") or 0)
            seed = str(item.get("seed") or "").strip().upper()

            if reaction_ms < MIN_HUMAN_REACTION_MS:
                anomalies.append(
                    f"[{station_label}] {callsign}: sub-human reaction {reaction_ms}ms (<{MIN_HUMAN_REACTION_MS}ms macro threshold)"
                )
                continue
            if not (0 <= accuracy_pct <= 100):
                anomalies.append(f"[{station_label}] {callsign}: out-of-range accuracy {accuracy_pct}%")
                continue
            if score < 0 or score > MAX_VALID_SCORE:
                anomalies.append(f"[{station_label}] {callsign}: out-of-bounds score {score}")
                continue
            if enforced_seed and not is_pace and seed != enforced_seed.strip().upper():
                anomalies.append(
                    f"[{station_label}] {callsign}: seed mismatch {seed!r} != enforced {enforced_seed.upper()!r}"
                )
                continue

            valid_entries.append(
                LeaderboardEntry(
                    entry_id=str(item.get("id") or f"{station_label}-{callsign}"),
                    callsign=callsign,
                    score=score,
                    sky_rating=sky_rating,
                    tier_label=str(item.get("tierLabel") or "ROOKIE"),
                    median_reaction_ms=reaction_ms,
                    accuracy_pct=accuracy_pct,
                    peak_combo=peak_combo,
                    mode_id=str(item.get("modeId") or "combine_75"),
                    seed=seed,
                    is_pacesetter=is_pace,
                    station_name=station_label,
                )
            )

    deduped: dict[str, LeaderboardEntry] = {}
    for entry in valid_entries:
        prev = deduped.get(entry.entry_id)
        if prev is None or entry.score > prev.score:
            deduped[entry.entry_id] = entry

    sorted_board = sorted(
        deduped.values(),
        key=lambda e: (-e.score, -e.sky_rating, e.median_reaction_ms),
    )[: max(1, top_limit)]

    return ValidationReport(
        stations_audited=len(snapshots),
        total_sessions_played=total_sessions,
        valid_fan_entries=len(deduped),
        flagged_anomalies=anomalies,
        merged_podium=sorted_board,
    )


def format_markdown_report(report: ValidationReport) -> str:
    """Render a clean Cloud9 Event Booth Day-End Markdown summary table."""
    lines = [
        "# SkyPulse C9 — Multi-Station Event Booth Audit & Podium Report",
        "",
        f"- **Booth Stations Audited:** {report.stations_audited}",
        f"- **Total Fan Sessions Played:** {report.total_sessions_played}",
        f"- **Verified Fan Entries:** {report.valid_fan_entries}",
        f"- **Anomalies Flagged:** {len(report.flagged_anomalies)}",
        "",
        "## Merged Top Podium",
        "",
        "| Rank | Callsign | Score | SkyRating | Tier | Median Reflex | Accuracy | Station |",
        "| ---: | :--- | ---: | ---: | :--- | ---: | ---: | :--- |",
    ]

    for idx, entry in enumerate(report.merged_podium, start=1):
        lines.append(
            f"| #{idx} | `{entry.callsign}` | **{entry.score:,}** | {entry.sky_rating} SR | "
            f"{entry.tier_label} | {entry.median_reaction_ms} ms | {entry.accuracy_pct}% | {entry.station_name} |"
        )

    if report.flagged_anomalies:
        lines.extend(["", "## Anti-Cheat & Seed Integrity Warnings", ""])
        for warning in report.flagged_anomalies:
            lines.append(f"- {warning}")

    return "\n".join(lines) + "\n"


def main() -> int:
    """CLI entry point for offline multi-station booth JSON auditing."""
    parser = argparse.ArgumentParser(
        description="Validate and merge offline SkyPulse C9 event booth leaderboard JSON exports."
    )
    parser.add_argument("snapshots", nargs="+", type=Path, help="Paths to exported kiosk JSON files")
    parser.add_argument("--seed", default=None, help="Optional tournament seed to enforce across all fan runs")
    parser.add_argument("--include-pacesetters", action="store_true", help="Include default pacesetter rows")
    parser.add_argument("--markdown-out", type=Path, default=None, help="Optional output path for Markdown summary")
    args = parser.parse_args()

    loaded: list[dict[str, Any]] = []
    for snapshot_path in args.snapshots:
        loaded.append(json.loads(snapshot_path.read_text(encoding="utf-8")))

    report = validate_and_merge_snapshots(
        loaded,
        include_pacesetters=args.include_pacesetters,
        enforced_seed=args.seed,
    )
    md = format_markdown_report(report)
    if args.markdown_out:
        args.markdown_out.write_text(md, encoding="utf-8")
    else:
        print(md)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
