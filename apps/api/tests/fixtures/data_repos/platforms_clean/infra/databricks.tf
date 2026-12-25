resource "databricks_cluster" "shared" {
  cluster_name            = "shared-analytics"
  spark_version           = "15.4.x-scala2.12"
  node_type_id            = "i3.xlarge"
  autotermination_minutes = 30
  num_workers             = 8

  aws_attributes {
    availability   = "SPOT_WITH_FALLBACK"
    first_on_demand = 1
  }
}

resource "databricks_job" "nightly" {
  name = "nightly"

  job_cluster {
    job_cluster_key = "nightly"
    new_cluster {
      spark_version = "15.4.x-scala2.12"
      node_type_id  = "i3.xlarge"
      num_workers   = 4
    }
  }

  task {
    task_key        = "run"
    job_cluster_key = "nightly"
    notebook_task {
      notebook_path = "/Jobs/nightly"
    }
  }
}
