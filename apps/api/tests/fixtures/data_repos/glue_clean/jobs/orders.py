import sys

from awsglue.context import GlueContext
from awsglue.job import Job
from awsglue.utils import getResolvedOptions
from pyspark.context import SparkContext

args = getResolvedOptions(sys.argv, ["JOB_NAME"])
glue = GlueContext(SparkContext.getOrCreate())
job = Job(glue)
job.init(args["JOB_NAME"], args)

orders = glue.create_dynamic_frame.from_catalog(
    database="sales", table_name="orders", push_down_predicate="dt >= '2026-01-01'", transformation_ctx="orders"
)
orders.toDF().write.mode("overwrite").partitionBy("dt").parquet("s3://example-lake/orders/")
job.commit()
