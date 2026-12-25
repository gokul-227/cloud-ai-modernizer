resource "databricks_cluster" "shared" {
  cluster_name            = "shared-analytics"
  spark_version           = "11.3.x-scala2.12"
  node_type_id            = "i3.xlarge"
  autotermination_minutes = 0
  num_workers             = 8

  aws_attributes {
    availability = "ON_DEMAND"
  }
}

resource "databricks_job" "nightly" {
  name                = "nightly"
  existing_cluster_id = databricks_cluster.shared.id

  notebook_task {
    notebook_path = "/Jobs/nightly"
  }
}
