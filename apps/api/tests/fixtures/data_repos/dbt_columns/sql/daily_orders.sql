create table mart.daily_orders as
select o.created_on as day, count(o.id) as orders
from shop.orders o
group by 1;
