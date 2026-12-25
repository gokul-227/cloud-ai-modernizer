# Data-engineering fixture corpus (ASM-F-047)

Small synthetic repositories (no customer code). Each folder holds the files of one repository and an
`expected.json` listing every `data.*` rule id that must fire on it, and nothing else. `test_data_corpus.py`
runs the pipelines analyzer on every folder, prints precision and recall per rule, and fails on any
missed or unexpected rule. `__FAKE_SECRET__` is replaced at test time with a value assembled in code, so
no credential-looking literal is committed.

`streaming_*` (ASM-F-034) cover EMR, Kinesis, Firehose, MSK, Lambda stream consumers and Step Functions
running Glue, in Terraform, CloudFormation YAML and an Amazon States Language file.

`platforms_*` (ASM-F-038) cover Snowflake warehouses and Databricks clusters, jobs (Terraform) and job JSON.
