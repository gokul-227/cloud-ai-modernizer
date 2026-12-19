# Cloud AI Modernizer data engineering handoff

## Delivered locally

- New archive reviews collect Airflow DAG and task settings, dbt models and schema declarations, PySpark and Scala operations, SQL statements, Python Kafka clients, selected managed job definitions and warehouse resources. The analyzer uses the standard library and shares metadata checks and secret detection with existing code.
- The review detail page shows inventory, directed read and write relationships and related findings. Source links use the reviewed archive, path and line. The separate lineage list keeps file evidence visible on small screens. The project already has Files and the migration plan, so the review section is not repeated there.
- Plans use the existing cloud map and wave algorithm. Data jobs, datasets, warehouse resources and topics contribute prerequisites. Cloud targets are suggestions. Existing Terraform starters do not implement these new service types.
- Updated the user guide, architecture, gap analysis, roadmap and changelog. No new schema, dependency, permission, billing or integration changes. No commit, push, deployment, network or database operation. The pre-existing untracked API virtual environment link is untouched.

## Verification

From apps/api, the following passed with standalone tools.

```sh
ruff check src tests
PYTHONPATH=src python3 -B -m unittest tests.test_pipelines
mypy --config-file= --strict --follow-imports=silent src/acf/domains/review/{planning,explore,analyzers/{code_index,metadata,pipelines,base}}.py tests/test_pipelines.py
```

All 11 in-memory fixture tests passed. They cover TaskFlow, dynamic mapping, dependencies, Jinja configuration, schema tests, Spark chains, SQL comments and embedded statements, Kafka dictionaries and safe settings, URL credential omission, managed definitions, evidence lines, empty input and plan graph direction. The initial Airflow test exposed a missed set_upstream call. The handler now runs before unrelated call filtering. No existing test expectations changed.

The configured mypy command could not load the Pydantic plugin. The broader standalone check below failed with 89 errors across engine.py (37), ai.py (32), cloud_map.py (17) and test_planning.py (3), including missing imports and strict typing errors. Comparing the same tracked files with Git HEAD through mypy shadow files showed identical error messages and counts after removing line numbers. An initial comparison mixed new tests and analyzer code with the old snapshot interface and produced five additional errors on the baseline side. The corrected comparison used only files present in both versions.

```sh
mypy --config-file= --strict --follow-imports=silent src/acf/domains/review/{planning,engine,ai,cloud_map,explore,analyzers/{code_index,metadata,pipelines,base}}.py tests/test_{pipelines,planning}.py
```

Node assertions passed for the Files URL, special character encoding and absent or redacted locations. Node warned about module type detection. Git diff whitespace checks passed.

## Unverified

Both installed dependency directories link to a different checkout. The directory restriction prevented using them. Standalone Python lacks pytest and the new end-to-end planner unit case could not import yaml. No standalone TypeScript compiler, ESLint or Vitest was available. The added React tests, web typecheck and lint, broader API suite and planner integration remain unverified. The normal API fixture reads an environment file and recreates a database. No PostgreSQL, API contract, browser, phone layout or live end-to-end run was performed.

## Limits

Static patterns can miss dynamic names, custom dbt layouts, YAML features, indirect task calls and client defaults. Kafka configuration analysis covers Python. Managed definitions use literal markers and Azure dataset references. SQL dialects, nested queries, comments and Spark expressions can produce false matches. Literal dataset names may refer to different systems. Check inferred dependencies and findings before acting. Files opens only the latest source and warns about older links. The analyzer does not measure row counts, runtime or spend. Phase 10 still needs synthetic execution and a validated optimisation PR.
