# Data-engineering fixture corpus (ASM-F-047)

Small synthetic repositories (no customer code). Each folder holds the files of one repository and an
`expected.json` listing every `data.*` rule id that must fire on it, and nothing else. `test_data_corpus.py`
runs the pipelines analyzer on every folder, prints precision and recall per rule, and fails on any
missed or unexpected rule. `__FAKE_SECRET__` is replaced at test time with a value assembled in code, so
no credential-looking literal is committed.

`streaming_*` (ASM-F-034) cover EMR, Kinesis, Firehose, MSK, Lambda stream consumers and Step Functions
running Glue, in Terraform, CloudFormation YAML and an Amazon States Language file.

`platforms_*` (ASM-F-038) cover Snowflake warehouses and Databricks clusters, jobs (Terraform) and job JSON.

`dbt_governance` (ASM-F-039): 3 dbt models, 1 with tests (33 % coverage), one untagged personal-data column
(`email`) and one tagged (`phone`), an enforced contract, an owner and the dbt-expectations package.

`legacy_etl` (ASM-F-043): an SSIS package (2012+ format, with a connection string that must never be read),
a Pentaho transformation and job, a Talend job item and an Informatica PowerCenter export with its usual
`<!DOCTYPE POWERMART SYSTEM "powrmart.dtd">` line (allowed: no entities, nothing is fetched).

`dbt_columns` (ASM-F-036): three dbt models (two staging, one mart joining two CTEs) and one `CREATE TABLE ... AS SELECT`, with exact expected column lineage in `test_column_lineage.py`.
