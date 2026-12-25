CREATE TABLE fact_orders (
  id BIGSERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL,
  customer_id INT NOT NULL,
  total NUMERIC(12,2) NOT NULL
);
