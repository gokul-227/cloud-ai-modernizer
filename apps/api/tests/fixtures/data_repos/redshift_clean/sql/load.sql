COPY analytics.fact_sales FROM 's3://example-lake/sales/' IAM_ROLE default FORMAT AS PARQUET;
ANALYZE analytics.fact_sales;
