with source as (

    select * from {{ source('iot_app', 'devices') }}

),

renamed as (

    select
        device_id::text as device_id,
        name::text as device_name,
        status::text as device_status,
        created_at at time zone 'UTC' as registered_at
    from source

)

select * from renamed
