#!/usr/bin/env python3
"""Validate the event dataset used by World Conflict Atlas.

Run from the repository root:
    python3 tools/test_events.py

This validates data structure and indexing, not the historical truth of each claim.
"""
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "src" / "events.json"
REQUIRED = (
    "Year",
    "Date / period",
    "Attacking state(s)",
    "Target state / territory",
    "Event / operation",
    "Type of action",
    "Context / caveat",
    "Source URL",
)


def main():
    try:
        events = json.loads(DATA.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"FAIL: unable to load {DATA}: {exc}")
        return 1

    errors = []
    warnings = []
    seen = set()

    if not isinstance(events, list):
        print("FAIL: top-level event data must be a JSON array.")
        return 1

    for index, event in enumerate(events):
        label = event.get("Event / operation", f"record #{index + 1}")
        for field in REQUIRED:
            if field not in event or event[field] is None or str(event[field]).strip() == "":
                errors.append(f"{label}: missing required field {field!r}")

        year = event.get("Year")
        if not isinstance(year, int) or isinstance(year, bool) or not 1900 <= year <= 2026:
            errors.append(f"{label}: Year must be an integer from 1900 through 2026")
            continue

        key = (year, str(event.get("Event / operation", "")).strip().casefold())
        if key in seen:
            errors.append(f"{label}: duplicate event title for indexed year {year}")
        seen.add(key)

        source = str(event.get("Source URL", "")).strip()
        parsed = urlparse(source)
        if parsed.scheme != "https" or not parsed.netloc:
            errors.append(f"{label}: Source URL must be an absolute HTTPS URL")

        date_text = str(event.get("Date / period", ""))
        date_years = {int(y) for y in re.findall(r"(?<!\d)(?:19|20)\d{2}(?!\d)", date_text)}
        if date_years and year not in date_years:
            warnings.append(
                f"{label}: indexed year {year} does not appear in date/period "
                f"{date_text!r}; review whether the record is intentionally indexed "
                "to a major operation within a multi-year period"
            )

    if errors:
        print(f"FAIL: {len(errors)} data validation error(s)")
        for item in errors:
            print(f"  - {item}")
        return 1

    print(f"PASS: {len(events)} event records have required fields, valid year indexes, "
          "unique year/title pairs, and HTTPS source URLs.")
    if warnings:
        print(f"REVIEW: {len(warnings)} date/year alignment warning(s)")
        for item in warnings:
            print(f"  - {item}")
    else:
        print("PASS: indexed years appear within each recorded date/period.")
    print("Note: structural validation does not independently verify historical claims or source contents.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
