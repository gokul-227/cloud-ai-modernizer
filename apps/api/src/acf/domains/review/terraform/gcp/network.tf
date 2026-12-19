# VPC networks have no labels field. Record the tags in the description.
resource "google_compute_network" "main" {
  name                    = var.prefix
  auto_create_subnetworks = false
  description             = jsonencode(local.tags)
}
