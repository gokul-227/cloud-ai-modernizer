resource "aws_vpc" "main" {
  cidr_block = var.network_range
  tags       = local.tags
}
