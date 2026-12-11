{{
    config(
        materialized='incremental',
        unique_key=['device_id', 'reading_hour'],
        incremental_strategy='delete+insert',
        on_schema_change='fail'
    )
}}

-- One row per device per hour. On incremental runs it recomputes every device-hour that
-- received a reading with an id above the highest id already processed. Ids grow with
-- insert order, so a late reading with an old timestamp still reopens its hour.

with readings as (

    select * from {{ ref('stg_sensor_readings') }}

),

{% if is_incremental() %}

affected_hours as (

    select distinct
        device_id,
        reading_hour
    from readings
    where reading_id > (
        select coalesce(max(processed.max_reading_id), 0)
        from {{ this }} as processed
    )

),

readings_to_process as (

    select readings.*
    from readings
    inner join affected_hours
        on
            readings.device_id = affected_hours.device_id
            and readings.reading_hour = affected_hours.reading_hour

),

{% else %}

readings_to_process as (

    select * from readings

),

{% endif %}

aggregated as (

    select
        device_id,
        reading_hour,
        count(*) as reading_count,
        count(*) filter (where is_flagged) as flagged_reading_count,
        avg(temperature_c_clean) as avg_temperature_c,
        min(temperature_c_clean) as min_temperature_c,
        max(temperature_c_clean) as max_temperature_c,
        avg(vibration_clean) as avg_vibration,
        min(vibration_clean) as min_vibration,
        max(vibration_clean) as max_vibration,
        count(*) filter (where is_anomaly) as anomaly_count,
        max(reading_id) as max_reading_id
    from readings_to_process
    group by device_id, reading_hour

)

select
    device_id::text as device_id,
    reading_hour::timestamptz as reading_hour,
    reading_count::integer as reading_count,
    flagged_reading_count::integer as flagged_reading_count,
    avg_temperature_c::double precision as avg_temperature_c,
    min_temperature_c::double precision as min_temperature_c,
    max_temperature_c::double precision as max_temperature_c,
    avg_vibration::double precision as avg_vibration,
    min_vibration::double precision as min_vibration,
    max_vibration::double precision as max_vibration,
    anomaly_count::integer as anomaly_count,
    max_reading_id::bigint as max_reading_id
from aggregated
