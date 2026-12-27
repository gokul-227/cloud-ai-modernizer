select
    id as customer_id,
    upper(email_domain) as domain
from {{ source('shop', 'customers') }}
