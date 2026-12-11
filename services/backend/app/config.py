from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    database_url: str = "postgresql://iot_user:iot_password@localhost:5432/iot_monitoring"
    mqtt_broker_host: str = "localhost"
    mqtt_broker_port: int = 1883

    temperature_threshold: float = 80.0
    vibration_threshold: float = 8.0

    # Schema where dbt builds the marts (analytics/), read by /analytics endpoints.
    analytics_schema: str = "analytics_marts"

settings = Settings()