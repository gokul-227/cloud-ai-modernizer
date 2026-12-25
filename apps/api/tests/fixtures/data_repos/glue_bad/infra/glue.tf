resource "aws_glue_job" "orders_legacy" {
  name         = "orders-legacy"
  role_arn     = aws_iam_role.glue.arn
  glue_version = "1.0"
  worker_type  = "G.2X"
  number_of_workers = 2

  command {
    script_location = "s3://example-scripts/orders.py"
  }

  default_arguments = {
    "--job-bookmark-option" = "job-bookmark-enable"
  }
}

resource "aws_glue_job" "clickstream" {
  name              = "clickstream"
  role_arn          = aws_iam_role.glue.arn
  glue_version      = "4.0"
  worker_type       = "G.1X"
  number_of_workers = 40
  timeout           = 120
  max_retries       = 1

  command {
    script_location = "s3://example-scripts/clickstream.py"
  }
}
