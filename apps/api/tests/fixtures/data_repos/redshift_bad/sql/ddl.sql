-- Sales fact table
CREATE TABLE analytics.fact_sales (
  sale_id BIGINT,
  sale_date DATE,
  customer_id INT,
  product_id INT,
  amount DECIMAL(12,2) ENCODE RAW,
  quantity INT
);

CREATE TABLE analytics.dim_region (
  region_id INT,
  name VARCHAR(64)
);
