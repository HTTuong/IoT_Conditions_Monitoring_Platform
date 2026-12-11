-- One row per distinct reading. Exact duplicates (same device, timestamp and values)
-- are collapsed to the first inserted row. Bad values are flagged, never deleted:
-- the raw value stays, and a *_clean column holds only usable values for aggregation.

with source as (

    select * from {{ source('iot_app', 'telemetry') }}

),

renamed as (

    select
        id::bigint as reading_id,
        device_id::text as device_id,
        "timestamp" at time zone 'UTC' as reading_at,
        temperature::double precision as temperature_c,
        vibration::double precision as vibration,
        battery::double precision as battery_pct,
        connectivity::text as connectivity
    from source

),

deduplicated as (

    select
        *,
        row_number() over (
            partition by
                device_id,
                reading_at,
                temperature_c,
                vibration,
                battery_pct,
                connectivity
            order by reading_id
        ) as copy_number
    from renamed

),

flagged as (

    select
        reading_id,
        device_id,
        reading_at,
        temperature_c,
        vibration,
        battery_pct,
        connectivity,
        temperature_c is null or vibration is null as has_missing_value,
        coalesce(
            temperature_c not between {{ var('temperature_min_c') }} and {{ var('temperature_max_c') }},
            false
        ) as is_temperature_out_of_range,
        coalesce(vibration < {{ var('vibration_min') }}, false) as is_vibration_out_of_range,
        coalesce(
            battery_pct not between {{ var('battery_min_pct') }} and {{ var('battery_max_pct') }},
            false
        ) as is_battery_out_of_range
    from deduplicated
    where copy_number = 1

),

final as (

    select
        reading_id,
        device_id,
        reading_at,
        (reading_at at time zone 'UTC')::date as reading_date,
        date_trunc('hour', reading_at, 'UTC') as reading_hour,
        temperature_c,
        vibration,
        battery_pct,
        connectivity,
        case when not is_temperature_out_of_range then temperature_c end as temperature_c_clean,
        case when not is_vibration_out_of_range then vibration end as vibration_clean,
        has_missing_value,
        is_temperature_out_of_range,
        is_vibration_out_of_range,
        is_battery_out_of_range,
        (
            is_temperature_out_of_range
            or is_vibration_out_of_range
            or is_battery_out_of_range
        ) as is_out_of_range,
        coalesce(
            case when not is_temperature_out_of_range then temperature_c end
            > {{ var('temperature_threshold_c') }},
            false
        ) as is_temperature_anomaly,
        coalesce(
            case when not is_vibration_out_of_range then vibration end
            > {{ var('vibration_threshold') }},
            false
        ) as is_vibration_anomaly
    from flagged

)

select
    *,
    is_temperature_anomaly or is_vibration_anomaly as is_anomaly,
    has_missing_value or is_out_of_range as is_flagged
from final
