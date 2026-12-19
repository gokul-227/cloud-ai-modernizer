resource "aws_s3_bucket" "main" {
  for_each = toset(["base"])
  bucket   = "${var.prefix}-${each.key}"
  tags     = local.tags
}
