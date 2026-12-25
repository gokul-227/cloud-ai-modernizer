import org.apache.spark.sql.SparkSession

object Job {
  def main(args: Array[String]): Unit = {
    val spark = SparkSession.builder.config("spark.sql.adaptive.enabled", "false").getOrCreate()
    val orders = spark.read.parquet("s3://example-raw/orders/")
    orders.cache()
    orders.coalesce(1)
      .write.mode("overwrite").parquet("s3://example-lake/orders/")
  }
}
