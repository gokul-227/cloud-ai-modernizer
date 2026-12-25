resource "aws_emr_cluster" "batch" {
  name          = "nightly-batch"
  release_label = "emr-7.1.0"
  applications  = ["Spark"]

  master_instance_group {
    instance_type = "m5.xlarge"
  }

  core_instance_group {
    instance_type  = "m5.2xlarge"
    instance_count = 6
  }
}

resource "aws_kinesis_stream" "clicks" {
  name             = "clicks"
  shard_count      = 8
  retention_period = 168
}

resource "aws_kinesis_firehose_delivery_stream" "to_lake" {
  name        = "clicks-to-lake"
  destination = "extended_s3"

  extended_s3_configuration {
    bucket_arn         = "arn:aws:s3:::example-lake"
    role_arn           = "arn:aws:iam::000000000000:role/example"
    buffering_size     = 1
    buffering_interval = 60
  }
}

resource "aws_msk_cluster" "events" {
  cluster_name           = "events"
  kafka_version          = "3.6.0"
  number_of_broker_nodes = 3

  encryption_info {
    encryption_in_transit {
      client_broker = "TLS_PLAINTEXT"
    }
  }
}

resource "aws_lambda_event_source_mapping" "clicks_consumer" {
  event_source_arn  = aws_kinesis_stream.clicks.arn
  function_name     = "clicks-consumer"
  starting_position = "LATEST"
  batch_size        = 500
}
