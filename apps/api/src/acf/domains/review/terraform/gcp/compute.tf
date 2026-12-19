resource "google_cloud_run_v2_service" "app" {
  for_each = toset(["base"])
  name     = "${var.prefix}-${each.key}"
  location = var.region
  labels   = local.tags
  template {
    containers {
      image = var.image
    }
  }
}
