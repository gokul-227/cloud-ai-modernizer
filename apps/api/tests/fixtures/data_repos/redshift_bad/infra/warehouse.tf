resource "aws_redshift_cluster" "analytics" {
  cluster_identifier  = "analytics"
  node_type           = "dc2.large"
  number_of_nodes     = 4
  encrypted           = false
  publicly_accessible = true
  master_username     = "admin"
  manage_master_password = true
}
