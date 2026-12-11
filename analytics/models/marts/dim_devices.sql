with devices as (

    select * from {{ ref('stg_devices') }}

),

reading_stats as (

    select
        device_id,
        min(reading_at) as first_seen_at,
        max(reading_at) as last_seen_at,
        count(*) as total_readings,
        count(*) filter (where is_flagged) as flagged_readings
    from {{ ref('stg_sensor_readings') }}
    group by device_id

)

select
    devices.device_id::text as device_id,
    devices.device_name::text as device_name,
    devices.device_status::text as device_status,
    devices.registered_at::timestamptz as registered_at,
    reading_stats.first_seen_at::timestamptz as first_seen_at,
    reading_stats.last_seen_at::timestamptz as last_seen_at,
    coalesce(reading_stats.total_readings, 0)::integer as total_readings,
    coalesce(reading_stats.flagged_readings, 0)::integer as flagged_readings
from devices
left join reading_stats
    on devices.device_id = reading_stats.device_id
