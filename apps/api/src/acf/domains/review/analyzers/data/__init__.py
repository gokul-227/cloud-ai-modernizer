"""Data-engineering rule sets (Glue, Redshift, Spark, Airflow) on top of the pipelines scan.

Static only: files are read as text or parsed with ``ast``; nothing is imported, rendered or run.
Every regular expression here is linear (no nested quantifiers over overlapping classes)."""
