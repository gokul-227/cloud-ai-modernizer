from pyspark.sql import SparkSession
from pyspark.sql import functions as F

spark = SparkSession.builder.getOrCreate()
schema = "id BIGINT, name STRING, code STRING, region STRING, dt DATE"

raw = spark.read.schema(schema).option("header", "true").csv("s3://example-raw/events/")
events = raw.withColumn("name", F.lower("name")).withColumn("code", F.trim("code"))
events.cache()
counts = events.groupBy("region").count()
counts.write.mode("overwrite").parquet("s3://example-lake/region_counts/")
events.write.mode("append").partitionBy("dt").parquet("s3://example-lake/events/")
events.unpersist()
