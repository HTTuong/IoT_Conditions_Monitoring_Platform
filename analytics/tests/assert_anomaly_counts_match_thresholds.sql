-- Recomputes hourly anomaly counts straight from the raw table, with the same thresholds and
-- physical range (dbt vars), and compares them with fct_readings_hourly.

with distinct_raw as (

    select distinct
        device_id,
        "timestamp",
        temperature,
        vibration,
        battery,
        connectivity
    from {{ source('iot_app', 'telemetry') }}

),

expected as (

    select
        device_id::text as device_id,
        date_trunc('hour', "timestamp") at time zone 'UTC' as reading_hour,
        count(*) filter (
            where (
                temperature > {{ var('temperature_threshold_c') }}
                and temperature <= {{ var('temperature_max_c') }}
            )
            or (vibration > {{ var('vibration_threshold') }})
        ) as anomaly_count
    from distinct_raw
    group by 1, 2

)

select
    expected.device_id,
    expected.reading_hour,
    expected.anomaly_count as expected_anomalies,
    hourly.anomaly_count as model_anomalies
from expected
left join {{ ref('fct_readings_hourly') }} as hourly
    on
        expected.device_id = hourly.device_id
        and expected.reading_hour = hourly.reading_hour
where expected.anomaly_count is distinct from hourly.anomaly_count
