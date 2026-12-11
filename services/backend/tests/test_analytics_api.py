"""API tests for /analytics, run against a real Postgres where dbt has built the marts
with the sample data from analytics/scripts/generate_readings.py (CI job analytics-dbt).
Skipped when no database is reachable, so `pytest` still works for the unit tests alone.
"""
from datetime import date, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError

from app.config import settings


def _marts_available() -> bool:
    try:
        engine = create_engine(settings.database_url, connect_args={"connect_timeout": 2})
        with engine.connect() as conn:
            return conn.execute(
                text("select to_regclass(:t) is not null"),
                {"t": f"{settings.analytics_schema}.mart_device_health_daily"},
            ).scalar_one()
    except OperationalError:
        return False


pytestmark = pytest.mark.skipif(
    not _marts_available(), reason="needs Postgres with the dbt marts built"
)


@pytest.fixture(scope="module")
def client():
    from fastapi.testclient import TestClient  # imported late: app.main connects on import

    from app.main import app

    with TestClient(app) as c:
        yield c


def test_default_range_is_the_last_seven_days_of_data(client):
    rows = client.get("/analytics/device-health").json()

    days = sorted({date.fromisoformat(r["report_date"]) for r in rows})
    assert days, "expected rows from the generated sample data"
    assert days[-1] - days[0] <= timedelta(days=6)


def test_days_parameter_sets_the_range_length(client):
    rows = client.get("/analytics/device-health", params={"days": 1}).json()

    assert len({r["report_date"] for r in rows}) == 1


def test_days_outside_limits_is_rejected(client):
    assert client.get("/analytics/device-health", params={"days": 0}).status_code == 422
    assert client.get("/analytics/device-health", params={"days": 93}).status_code == 422


def test_gap_device_shows_lower_completeness_and_long_gap(client):
    rows = client.get("/analytics/device-health", params={"device_id": "dbt-sim-002"}).json()

    gap_days = [r for r in rows if Decimal(r["longest_gap_minutes"] or 0) >= 180]
    assert len(gap_days) == 1
    assert Decimal(gap_days[0]["completeness_pct"]) < 100
    assert gap_days[0]["received_readings"] < gap_days[0]["expected_readings"]


def test_device_filter_returns_only_that_device(client):
    rows = client.get("/analytics/device-health", params={"device_id": "dbt-sim-001"}).json()

    assert rows
    assert {r["device_id"] for r in rows} == {"dbt-sim-001"}


def test_start_after_end_is_rejected(client):
    response = client.get(
        "/analytics/device-health", params={"start": "2026-01-10", "end": "2026-01-01"}
    )
    assert response.status_code == 422


def test_range_longer_than_limit_is_rejected(client):
    response = client.get(
        "/analytics/device-health", params={"start": "2026-01-01", "end": "2026-06-01"}
    )
    assert response.status_code == 422


def test_devices_lists_sample_devices_with_reading_totals(client):
    devices = {d["device_id"]: d for d in client.get("/analytics/devices").json()}

    for device_id in ("dbt-sim-001", "dbt-sim-002", "dbt-sim-003", "dbt-sim-004"):
        assert devices[device_id]["total_readings"] > 0


def test_missing_marts_answer_503_not_500(client, monkeypatch):
    monkeypatch.setattr(settings, "analytics_schema", "schema_that_does_not_exist")

    response = client.get("/analytics/devices")

    assert response.status_code == 503
    assert "dbt build" in response.json()["detail"]
