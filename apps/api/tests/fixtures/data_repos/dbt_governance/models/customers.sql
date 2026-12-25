select id, email, phone, created_at from {{ source('crm', 'customers') }}
