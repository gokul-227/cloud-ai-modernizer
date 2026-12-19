resource "google_sql_database_instance" "db" {
  for_each         = toset(["base"])
  name             = "${var.prefix}-${each.key}"
  region           = var.region
  database_version = "POSTGRES_16"
  settings {
    tier        = var.db_size
    user_labels = local.tags
    ip_configuration {
      ipv4_enabled    = false
      private_network = google_compute_network.main.id
    }
  }
}
