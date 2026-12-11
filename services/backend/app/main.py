from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from app.database import Base, engine
from app import models
from app.routers import devices, telemetry, alerts, analytics

app = FastAPI(title="Industrial Asset Monitoring API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], 
    allow_methods=["*"],
    allow_headers=["*"],
)

Base.metadata.create_all(bind=engine)

app.include_router(devices.router)
app.include_router(telemetry.router)
app.include_router(alerts.router)
app.include_router(analytics.router)

app.mount("/dashboard", StaticFiles(directory="static", html=True), name="dashboard")

@app.get("/health")
def health_check():
    return {"status": "ok"}