resource "google_storage_bucket" "main" {
  for_each                    = toset(["base"])
  name                        = "${var.prefix}-${each.key}"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  labels                      = local.tags
}
