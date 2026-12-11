# Run from analytics/. Uses the Postgres service from the repo's docker-compose.yml.
VENV ?= .venv
BIN := $(VENV)/bin
COMPOSE := docker compose -f ../docker-compose.yml

.PHONY: install db data late-data build build-full freshness lint typecheck thresholds docs serve check clean

install:  ## Create the virtualenv and install dbt, sqlfluff, mypy and psycopg
	python3 -m venv $(VENV)
	$(BIN)/pip install -r requirements.txt
	$(BIN)/dbt deps

db:  ## Start Postgres only
	$(COMPOSE) up -d postgres --wait

data:  ## Phase 1: (re)insert the dbt-sim-* devices and their readings
	$(BIN)/python scripts/generate_readings.py --phase 1

late-data:  ## Phase 2: insert the late-arriving reading
	$(BIN)/python scripts/generate_readings.py --phase 2

build:  ## Run all models and tests (incremental)
	$(BIN)/dbt build

build-full:  ## Rebuild everything from scratch; needed after `make data`, which deletes rows
	$(BIN)/dbt build --full-refresh

freshness:
	$(BIN)/dbt source freshness

lint:
	$(BIN)/sqlfluff lint models tests

typecheck:
	$(BIN)/mypy --strict scripts/

thresholds:  ## Fail if dbt thresholds differ from services/backend/app/config.py
	$(BIN)/python scripts/check_thresholds.py

docs:
	$(BIN)/dbt docs generate

serve: docs
	$(BIN)/dbt docs serve --port 8080

check:  ## What CI runs: build, insert the late reading, build again (incremental)
	$(MAKE) typecheck thresholds lint data build-full
	$(MAKE) late-data build freshness

clean:
	$(BIN)/dbt clean
