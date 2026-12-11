-- Every deduplicated staging reading must be counted exactly once in fct_readings_hourly.
-- Fails if the incremental model misses a late reading, or if duplicates leak through.

with staging as (

    select
        device_id,
        reading_hour,
        count(*) as reading_count
    from {{ ref('stg_sensor_readings') }}
    group by device_id, reading_hour

),

hourly as (

    select
        device_id,
        reading_hour,
        reading_count
    from {{ ref('fct_readings_hourly') }}

)

select
    coalesce(staging.device_id, hourly.device_id) as device_id,
    coalesce(staging.reading_hour, hourly.reading_hour) as reading_hour,
    staging.reading_count as staging_count,
    hourly.reading_count as hourly_count
from staging
full outer join hourly
    on
        staging.device_id = hourly.device_id
        and staging.reading_hour = hourly.reading_hour
where staging.reading_count is distinct from hourly.reading_count
