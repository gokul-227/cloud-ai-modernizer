resource "aws_emr_cluster" "batch" {
  name          = "nightly-batch"
  release_label = "emr-7.1.0"
  applications  = ["Spark"]

  auto_termination_policy {
    idle_timeout = 3600
  }

  master_instance_group {
    instance_type = "m5.xlarge"
  }

  core_instance_group {
    instance_type  = "m5.2xlarge"
    instance_count = 4
  }
}

resource "aws_emr_instance_group" "task" {
  cluster_id     = aws_emr_cluster.batch.id
  instance_type  = "m5.2xlarge"
  instance_count = 8
  bid_price      = "0.30"
}

resource "aws_kinesis_stream" "clicks" {
  name             = "clicks"
  retention_period = 24
  encryption_type  = "KMS"
  kms_key_id       = "alias/aws/kinesis"

  stream_mode_details {
    stream_mode = "ON_DEMAND"
  }
}

resource "aws_kinesis_firehose_delivery_stream" "to_lake" {
  name        = "clicks-to-lake"
  destination = "extended_s3"

  extended_s3_configuration {
    bucket_arn         = "arn:aws:s3:::example-lake"
    role_arn           = "arn:aws:iam::000000000000:role/example"
    buffering_size     = 128
    buffering_interval = 300
  }
}

resource "aws_msk_cluster" "events" {
  cluster_name           = "events"
  kafka_version          = "3.6.0"
  number_of_broker_nodes = 3

  encryption_info {
    encryption_in_transit {
      client_broker = "TLS"
    }
  }
}

resource "aws_lambda_event_source_mapping" "clicks_consumer" {
  event_source_arn               = aws_kinesis_stream.clicks.arn
  function_name                  = "clicks-consumer"
  starting_position              = "LATEST"
  function_response_types        = ["ReportBatchItemFailures"]
  maximum_retry_attempts         = 3
  bisect_batch_on_function_error = true
}
