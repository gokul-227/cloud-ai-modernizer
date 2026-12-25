from pyspark.sql import SparkSession
from pyspark.sql.functions import udf
from pyspark.sql.types import StringType

spark = SparkSession.builder.config("spark.sql.adaptive.enabled", "false").getOrCreate()

raw = spark.read.option("header", "true").option("inferSchema", "true").csv("s3://example-raw/events/")
lower_name = udf(lambda s: s.lower(), StringType())


@udf(returnType=StringType())
def strip_code(value):
    return value.strip()


events = raw.withColumn("name", lower_name("name")).withColumn("code", strip_code("code"))
events.cache()
regions = spark.read.parquet("s3://example-raw/regions/")
pairs = events.crossJoin(regions)

for region in ["eu", "us"]:
    print(region, events.filter(events.region == region).count())

pairs.coalesce(1).write.mode("overwrite").parquet("s3://example-lake/pairs/")
events.write.mode("append").parquet("s3://example-lake/events/")
