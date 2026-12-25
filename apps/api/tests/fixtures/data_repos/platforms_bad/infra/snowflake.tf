resource "snowflake_warehouse" "reporting" {
  name              = "REPORTING_WH"
  warehouse_size    = "XXLARGE"
  auto_suspend      = 0
  min_cluster_count = 3
  max_cluster_count = 6
}
