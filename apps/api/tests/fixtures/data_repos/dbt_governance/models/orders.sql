select o.id, o.customer_id, o.total from {{ source('shop', 'orders') }} o join {{ ref('customers') }} c on c.id = o.customer_id
