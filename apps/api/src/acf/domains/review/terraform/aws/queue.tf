resource "aws_sqs_queue" "main" {
  for_each = toset(["base"])
  name     = "${var.prefix}-${each.key}"
  tags     = local.tags
}
