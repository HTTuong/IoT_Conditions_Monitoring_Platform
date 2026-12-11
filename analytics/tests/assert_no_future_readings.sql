-- A reading time in the future means a broken device clock or a timezone bug.

select
    reading_id,
    device_id,
    reading_at
from {{ ref('stg_sensor_readings') }}
where reading_at > now()
