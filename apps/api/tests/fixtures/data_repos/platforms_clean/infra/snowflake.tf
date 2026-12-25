resource "snowflake_warehouse" "reporting" {
  name              = "REPORTING_WH"
  warehouse_size    = "SMALL"
  auto_suspend      = 60
  min_cluster_count = 1
  max_cluster_count = 3
}
