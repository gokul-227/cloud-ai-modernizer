# Data-engineering fixture corpus (ASM-F-047)

Small synthetic repositories (no customer code). Each folder holds the files of one repository and an
`expected.json` listing every `data.*` rule id that must fire on it, and nothing else. `test_data_corpus.py`
runs the pipelines analyzer on every folder, prints precision and recall per rule, and fails on any
missed or unexpected rule. `__FAKE_SECRET__` is replaced at test time with a value assembled in code, so
no credential-looking literal is committed.
