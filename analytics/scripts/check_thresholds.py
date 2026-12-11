"""Fail if the dbt anomaly thresholds differ from the backend's.

The thresholds are defined twice: in services/backend/app/config.py (the app raises alerts)
and in analytics/dbt_project.yml (the models count anomalies). This keeps them in step.
The backend file is read with `ast`, so none of the backend's dependencies are needed.
"""

from __future__ import annotations

import ast
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BACKEND_CONFIG = ROOT / "services" / "backend" / "app" / "config.py"
DBT_PROJECT = ROOT / "analytics" / "dbt_project.yml"

# backend setting name -> dbt var name
PAIRS: dict[str, str] = {
    "temperature_threshold": "temperature_threshold_c",
    "vibration_threshold": "vibration_threshold",
}


def backend_values(path: Path) -> dict[str, float]:
    values: dict[str, float] = {}
    for node in ast.walk(ast.parse(path.read_text())):
        if (
            isinstance(node, ast.AnnAssign)
            and isinstance(node.target, ast.Name)
            and node.target.id in PAIRS
            and isinstance(node.value, ast.Constant)
            and isinstance(node.value.value, (int, float))
        ):
            values[node.target.id] = float(node.value.value)
    return values


def dbt_values(path: Path) -> dict[str, float]:
    text = path.read_text()
    values: dict[str, float] = {}
    for name in PAIRS.values():
        match = re.search(rf"^\s+{re.escape(name)}:\s*(-?[0-9.]+)\s*$", text, re.MULTILINE)
        if match:
            values[name] = float(match.group(1))
    return values


def main() -> int:
    backend = backend_values(BACKEND_CONFIG)
    dbt = dbt_values(DBT_PROJECT)
    ok = True
    for setting, var in PAIRS.items():
        app_value = backend.get(setting)
        dbt_value = dbt.get(var)
        if app_value is None or dbt_value is None:
            print(f"MISSING  {setting}={app_value} (backend)  {var}={dbt_value} (dbt)")
            ok = False
        elif app_value != dbt_value:
            print(f"MISMATCH {setting}={app_value} (backend)  {var}={dbt_value} (dbt)")
            ok = False
        else:
            print(f"OK       {setting}={app_value} matches {var}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
