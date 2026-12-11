"""Read-only endpoints over the dbt marts built in analytics/.

The marts live in their own schema (settings.analytics_schema). If dbt has not been run,
the tables do not exist and the endpoints answer 503 instead of 500.
"""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session

from app import schemas
from app.config import settings
from app.database import get_db

router = APIRouter(prefix="/analytics", tags=["analytics"])

MAX_RANGE_DAYS = 92


def _table(name: str) -> str:
    # The schema comes from server settings, never from the request; quote it anyway.
    schema = settings.analytics_schema.replace('"', '""')
    return f'"{schema}".{name}'


def _query(db: Session, sql: str, params: dict) -> list[dict]:
    try:
        return [dict(row) for row in db.execute(text(sql), params).mappings()]
    except ProgrammingError as exc:
        db.rollback()
        raise HTTPException(
            status_code=503,
            detail="Analytics models are not built yet: run `dbt build` in analytics/",
        ) from exc


@router.get("/device-health", response_model=list[schemas.DeviceHealthDay])
def device_health(
    start: date | None = Query(None, description="First day (UTC). Default: `days` days up to `end`."),
    end: date | None = Query(None, description="Last day (UTC). Default: latest day in the data."),
    days: int = Query(7, ge=1, le=MAX_RANGE_DAYS, description="Range length when `start` is omitted."),
    device_id: str | None = Query(None, max_length=50),
    db: Session = Depends(get_db),
):
    table = _table("mart_device_health_daily")
    if end is None:
        rows = _query(db, f"select max(report_date) as latest from {table}", {})
        end = rows[0]["latest"] if rows and rows[0]["latest"] else date.today()
    if start is None:
        start = end - timedelta(days=days - 1)
    if start > end:
        raise HTTPException(status_code=422, detail="start must not be after end")
    if (end - start).days >= MAX_RANGE_DAYS:
        raise HTTPException(status_code=422, detail=f"range is limited to {MAX_RANGE_DAYS} days")

    sql = f"""
        select device_id, report_date, expected_readings, received_readings, completeness_pct,
               flagged_readings, anomaly_count, longest_gap_minutes
        from {table}
        where report_date between :start and :end
          and (cast(:device_id as text) is null or device_id = :device_id)
        order by device_id, report_date
    """
    return _query(db, sql, {"start": start, "end": end, "device_id": device_id})


@router.get("/devices", response_model=list[schemas.DeviceSummary])
def device_summaries(db: Session = Depends(get_db)):
    sql = f"""
        select device_id, device_name, device_status, first_seen_at, last_seen_at,
               total_readings, flagged_readings
        from {_table("dim_devices")}
        order by device_id
    """
    return _query(db, sql, {})
