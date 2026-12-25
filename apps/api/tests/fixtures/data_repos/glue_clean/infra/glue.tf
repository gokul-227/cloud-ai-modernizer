resource "aws_glue_job" "orders" {
  name              = "orders"
  role_arn          = aws_iam_role.glue.arn
  glue_version      = "4.0"
  worker_type       = "G.1X"
  number_of_workers = 10
  timeout           = 60
  max_retries       = 1
  execution_class   = "FLEX"

  command {
    script_location = "s3://example-scripts/orders.py"
  }

  default_arguments = {
    "--job-bookmark-option"  = "job-bookmark-enable"
    "--enable-auto-scaling"  = "true"
  }
}
