-- One row per device per UTC day, from the device's first reading to the latest reading in
-- the data (the watermark). Days with no readings are kept, with received_readings = 0.
--
-- expected_readings counts the 5-second slots in the part of the day the device was
-- supposed to be sending: from its first reading (or midnight) to the watermark plus one
-- interval (or the next midnight). Using the watermark instead of now() keeps the result
-- reproducible and does not blame devices for data that has not been loaded yet.

with readings as (

    select * from {{ ref('stg_sensor_readings') }}

),

devices as (

    select
        device_id,
        first_seen_at
    from {{ ref('dim_devices') }}
    where first_seen_at is not null

),

watermark as (

    select max(reading_at) + interval '{{ var("expected_interval_seconds") }} seconds' as data_end_at
    from readings

),

device_days as (

    select
        devices.device_id,
        devices.first_seen_at,
        watermark.data_end_at,
        day_start::date as report_date
    from devices
    cross join watermark
    cross join lateral generate_series(
        (devices.first_seen_at at time zone 'UTC')::date,
        (watermark.data_end_at at time zone 'UTC')::date,
        interval '1 day'
    ) as day_start

),

windows as (

    select
        device_id,
        report_date,
        greatest(report_date::timestamp at time zone 'UTC', first_seen_at) as window_start_at,
        least((report_date + 1)::timestamp at time zone 'UTC', data_end_at) as window_end_at
    from device_days

),

gaps as (

    select
        device_id,
        reading_date,
        extract(
            epoch from reading_at - lag(reading_at) over (partition by device_id order by reading_at)
        ) / 60.0 as gap_minutes
    from readings

),

daily_readings as (

    select
        device_id,
        reading_date,
        count(*) as received_readings,
        count(*) filter (where is_flagged) as flagged_readings,
        count(*) filter (where is_anomaly) as anomaly_count
    from readings
    group by device_id, reading_date

),

daily_gaps as (

    select
        device_id,
        reading_date,
        max(gap_minutes) as longest_gap_minutes
    from gaps
    group by device_id, reading_date

),

joined as (

    select
        windows.device_id,
        windows.report_date,
        greatest(
            ceil(
                extract(epoch from windows.window_end_at - windows.window_start_at)
                / {{ var('expected_interval_seconds') }}
            ),
            0
        ) as expected_readings,
        coalesce(daily_readings.received_readings, 0) as received_readings,
        coalesce(daily_readings.flagged_readings, 0) as flagged_readings,
        coalesce(daily_readings.anomaly_count, 0) as anomaly_count,
        daily_gaps.longest_gap_minutes
    from windows
    left join daily_readings
        on
            windows.device_id = daily_readings.device_id
            and windows.report_date = daily_readings.reading_date
    left join daily_gaps
        on
            windows.device_id = daily_gaps.device_id
            and windows.report_date = daily_gaps.reading_date

)

select
    device_id::text as device_id,
    report_date::date as report_date,
    expected_readings::integer as expected_readings,
    received_readings::integer as received_readings,
    round(100.0 * received_readings / nullif(expected_readings, 0), 2)::numeric(7, 2)
        as completeness_pct,
    flagged_readings::integer as flagged_readings,
    anomaly_count::integer as anomaly_count,
    round(longest_gap_minutes, 2)::numeric(10, 2) as longest_gap_minutes
from joined
