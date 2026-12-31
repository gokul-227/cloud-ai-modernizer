with orders as (
    select customer_id, amount from {{ ref('stg_orders') }}
),
customers as (
    select customer_id, domain from {{ ref('stg_customers') }}
)
select
    customers.customer_id,
    customers.domain,
    sum(orders.amount) as revenue
from customers
join orders on orders.customer_id = customers.customer_id
group by 1, 2
