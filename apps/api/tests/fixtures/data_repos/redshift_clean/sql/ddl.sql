CREATE TABLE analytics.fact_sales (
  sale_id BIGINT,
  sale_date DATE ENCODE RAW,
  customer_id INT,
  amount DECIMAL(12,2) ENCODE AZ64
)
DISTKEY (customer_id)
SORTKEY (sale_date);
