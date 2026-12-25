// Only checks that ship today, each proven on a fixture corpus with a precision and recall gate in CI.
export const shippedChecks: [string, string[]][] = [
  ["AWS Glue", [
    "Out-of-support Glue versions", "Worker type and count sizing", "Auto scaling off", "Missing job timeout",
    "No retries", "Job bookmarks without transformation_ctx", "Reads without push-down predicates",
  ]],
  ["Amazon Redshift", [
    "Missing distribution style or key", "Missing sort key", "RAW column encoding", "Row-by-row INSERT VALUES",
    "COPY without ANALYZE", "Unencrypted clusters", "Publicly accessible clusters", "Enhanced VPC routing off",
    "Short snapshot retention", "Legacy node types",
  ]],
  ["Apache Spark", [
    "Python UDFs where a built-in exists", "count() inside loops", "cache() without unpersist()", "Cross joins",
    "Single-partition writes", "Data lake appends without partitions", "Adaptive query execution switched off", "Schema inferred on every read",
  ]],
  ["Apache Airflow", [
    "Work done every time the DAG file is parsed", "Credentials in DAG files", "Sensors in poke mode", "One failed run blocking all later runs",
    "Task dependency cycles", "Deprecated schedule_interval", "Missing task or DAG timeouts", "Backfill without a run limit",
  ]],
  ["EMR, Kinesis, Firehose, MSK, Lambda and Step Functions", [
    "EMR clusters without auto-termination", "Large EMR clusters without spot capacity", "Fixed Kinesis shard counts",
    "Long Kinesis retention", "Kinesis streams not encrypted at rest", "Firehose buffers that write many small files",
    "MSK accepting unencrypted client traffic", "Stream consumers without partial batch failure handling",
    "Glue jobs started from Step Functions without waiting", "Glue tasks without Retry and Catch",
  ]],
  ["Snowflake and Databricks", [
    "Snowflake warehouses that never or rarely suspend", "Large Snowflake warehouse sizes",
    "Multi-cluster warehouses that always run several clusters", "Databricks clusters that never terminate",
    "Databricks Runtime past end of support", "Databricks workers on on-demand capacity only",
    "Jobs running on all-purpose clusters",
  ]],
  ["Data quality and governance", [
    "dbt test coverage", "Great Expectations, Deequ, Soda, dbt-expectations and Elementary in use",
    "Columns named like personal data without tags or masking (by name only)", "Data contracts and ownership metadata",
  ]],
];
