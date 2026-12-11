"""Insert deterministic sample readings into the app's raw tables for the dbt models.

The data bypasses the API on purpose (like a manual backfill or a buggy importer), so it can
contain cases the API would reject or never produce:

* dbt-sim-001  clean device; values exactly on and just above the temperature threshold;
               one reading is held back in phase 1 and inserted in phase 2 (late arrival)
* dbt-sim-002  three hours with no readings (gap)
* dbt-sim-003  exact duplicate rows and null measurements
* dbt-sim-004  physically impossible values (out of range)

Phase 1 replaces all dbt-sim-* rows. Phase 2 only inserts the late reading, so running
`dbt build` between the two phases exercises the incremental model.
Values are seeded, so every run produces the same rows; timestamps end at the current hour
so that `dbt source freshness` passes.
"""

from __future__ import annotations

import argparse
import os
import random
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import psycopg

DEFAULT_DSN = "postgresql://iot_user:iot_password@localhost:5432/iot_monitoring"
DEVICE_PREFIX = "dbt-sim-"
# Matches the simulator, which publishes one reading every 5 seconds per device.
INTERVAL = timedelta(seconds=5)
SEED = 42

CLEAN, GAP, DIRTY, OUT_OF_RANGE = (f"{DEVICE_PREFIX}00{n}" for n in range(1, 5))
DEVICES: dict[str, str] = {
    CLEAN: "Pump A (clean, late reading)",
    GAP: "Pump B (3 hour gap)",
    DIRTY: "Fan C (duplicates and nulls)",
    OUT_OF_RANGE: "Motor D (impossible values)",
}

GAP_START = timedelta(hours=30)
GAP_LENGTH = timedelta(hours=3)
LATE_READING_OFFSET = timedelta(hours=36)  # from the first reading of dbt-sim-001
LATE_READING_TEMPERATURE = 85.5  # an anomaly, so the late row also changes anomaly counts

# Mirrors services/backend/app/models.py. The backend normally creates these tables on
# start-up; this lets the analytics job run against a bare Postgres container.
DDL = """
CREATE TABLE IF NOT EXISTS devices (
    id SERIAL PRIMARY KEY,
    device_id VARCHAR(50) NOT NULL,
    name VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_devices_device_id ON devices (device_id);
CREATE TABLE IF NOT EXISTS telemetry (
    id SERIAL PRIMARY KEY,
    device_id VARCHAR(50) NOT NULL REFERENCES devices (device_id),
    temperature DOUBLE PRECISION,
    vibration DOUBLE PRECISION,
    battery DOUBLE PRECISION,
    connectivity VARCHAR(10),
    timestamp TIMESTAMP WITHOUT TIME ZONE NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_telemetry_device_id ON telemetry (device_id);
"""


@dataclass(frozen=True)
class Reading:
    device_id: str
    temperature: float | None
    vibration: float | None
    battery: float | None
    connectivity: str | None
    timestamp: datetime  # naive UTC, like the backend writes it

    def as_row(self) -> tuple[str, float | None, float | None, float | None, str | None, datetime]:
        return (
            self.device_id,
            self.temperature,
            self.vibration,
            self.battery,
            self.connectivity,
            self.timestamp,
        )


def normal_reading(rng: random.Random, device_id: str, ts: datetime) -> Reading:
    temperature = rng.uniform(81.0, 120.0) if rng.random() < 0.02 else rng.uniform(20.0, 78.0)
    vibration = rng.uniform(8.1, 12.0) if rng.random() < 0.02 else rng.uniform(0.5, 7.5)
    return Reading(
        device_id=device_id,
        temperature=round(temperature, 1),
        vibration=round(vibration, 2),
        battery=round(rng.uniform(20.0, 100.0), 1),
        connectivity=rng.choice(["good", "good", "good", "weak", "poor"]),
        timestamp=ts,
    )


def late_reading_time(start: datetime) -> datetime:
    return start + LATE_READING_OFFSET


def build_readings(
    device_id: str, start: datetime, end: datetime, stats: Counter[str]
) -> list[Reading]:
    rng = random.Random(f"{SEED}-{device_id}")
    readings: list[Reading] = []
    ts = start
    i = 0
    while ts < end:
        base = normal_reading(rng, device_id, ts)
        r: Reading | None = base
        offset = ts - start

        if device_id == CLEAN:
            if ts == late_reading_time(start):
                stats["late reading held back for phase 2"] += 1
                r = None
            elif i == 100:
                r = Reading(device_id, 80.0, base.vibration, base.battery, base.connectivity, ts)
                stats["temperature exactly 80.0 (not an anomaly)"] += 1
            elif i == 101:
                r = Reading(device_id, 80.1, base.vibration, base.battery, base.connectivity, ts)
                stats["temperature 80.1 (anomaly)"] += 1
        elif device_id == GAP and GAP_START <= offset < GAP_START + GAP_LENGTH:
            stats["readings missing in the gap"] += 1
            r = None
        elif device_id == DIRTY:
            if i % 1500 == 0:
                r = Reading(device_id, None, None, base.battery, base.connectivity, ts)
                stats["temperature and vibration null"] += 1
            elif i % 700 == 0:
                r = Reading(device_id, None, base.vibration, base.battery, base.connectivity, ts)
                stats["temperature null"] += 1
            elif i % 900 == 0:
                r = Reading(device_id, base.temperature, None, base.battery, base.connectivity, ts)
                stats["vibration null"] += 1
        elif device_id == OUT_OF_RANGE:
            if i % 800 == 0:
                r = Reading(device_id, 250.0, base.vibration, base.battery, base.connectivity, ts)
                stats["temperature 250.0 (above 200)"] += 1
            elif i % 1100 == 0:
                r = Reading(device_id, -80.0, base.vibration, base.battery, base.connectivity, ts)
                stats["temperature -80.0 (below -50)"] += 1
            elif i % 1300 == 0:
                r = Reading(device_id, base.temperature, -1.0, base.battery, base.connectivity, ts)
                stats["vibration -1.0 (negative)"] += 1
            elif i % 1700 == 0:
                r = Reading(device_id, base.temperature, base.vibration, 130.0, base.connectivity, ts)
                stats["battery 130.0 (above 100)"] += 1

        if r is not None:
            readings.append(r)
            if device_id == DIRTY and i % 1000 == 1:
                readings.append(r)  # exact duplicate: same device, timestamp and values
                stats["exact duplicate rows"] += 1
        ts += INTERVAL
        i += 1
    return readings


def copy_readings(conn: psycopg.Connection[tuple[object, ...]], readings: list[Reading]) -> None:
    with conn.cursor() as cur:
        with cur.copy(
            "COPY telemetry (device_id, temperature, vibration, battery, connectivity, timestamp)"
            " FROM STDIN"
        ) as copy:
            for r in readings:
                copy.write_row(r.as_row())


def phase_one(conn: psycopg.Connection[tuple[object, ...]], days: int) -> None:
    end = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0, tzinfo=None)
    start = end - timedelta(days=days)
    pattern = f"{DEVICE_PREFIX}%"

    with conn.cursor() as cur:
        cur.execute(DDL)
        cur.execute("DELETE FROM telemetry WHERE device_id LIKE %s", (pattern,))
        cur.execute("DELETE FROM devices WHERE device_id LIKE %s", (pattern,))
        for device_id, name in DEVICES.items():
            cur.execute(
                "INSERT INTO devices (device_id, name, status, created_at)"
                " VALUES (%s, %s, 'active', %s)",
                (device_id, name, start - timedelta(days=1)),
            )

    stats: Counter[str] = Counter()
    total = 0
    for device_id in DEVICES:
        readings = build_readings(device_id, start, end, stats)
        copy_readings(conn, readings)
        total += len(readings)
        print(f"{device_id}: {len(readings)} rows")

    print(f"Phase 1: {total} telemetry rows from {start} to {end} (UTC)")
    for case, count in sorted(stats.items()):
        print(f"  {case}: {count}")


def phase_two(conn: psycopg.Connection[tuple[object, ...]]) -> None:
    with conn.cursor() as cur:
        cur.execute("SELECT min(timestamp) FROM telemetry WHERE device_id = %s", (CLEAN,))
        row = cur.fetchone()
        if row is None or row[0] is None:
            raise SystemExit("No phase 1 data found: run with --phase 1 first")
        start = row[0]
        assert isinstance(start, datetime)
        late_ts = late_reading_time(start)

        cur.execute(
            "SELECT count(*) FROM telemetry WHERE device_id = %s AND timestamp = %s",
            (CLEAN, late_ts),
        )
        existing = cur.fetchone()
        if existing is not None and existing[0] != 0:
            print(f"Phase 2: late reading at {late_ts} already present, nothing to do")
            return

    late = Reading(CLEAN, LATE_READING_TEMPERATURE, 3.2, 64.0, "weak", late_ts)
    copy_readings(conn, [late])
    print(f"Phase 2: inserted 1 late reading for {CLEAN} at {late_ts} (UTC)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    parser.add_argument("--dsn", default=os.environ.get("DATABASE_URL", DEFAULT_DSN))
    parser.add_argument("--phase", type=int, choices=(1, 2), default=1)
    parser.add_argument("--days", type=int, default=2)
    args = parser.parse_args()

    dsn: str = args.dsn
    phase: int = args.phase
    days: int = args.days

    with psycopg.connect(dsn) as conn:
        if phase == 1:
            phase_one(conn, days)
        else:
            phase_two(conn)


if __name__ == "__main__":
    main()
