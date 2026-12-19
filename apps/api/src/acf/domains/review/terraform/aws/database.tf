resource "aws_db_instance" "db" {
  for_each            = toset(["base"])
  identifier          = "${var.prefix}-${each.key}"
  engine              = "postgres"
  instance_class      = var.db_size
  allocated_storage   = 20
  username            = var.db_user
  password            = var.database_password
  storage_encrypted   = true
  publicly_accessible = false
  deletion_protection = true
  tags                = local.tags
}
