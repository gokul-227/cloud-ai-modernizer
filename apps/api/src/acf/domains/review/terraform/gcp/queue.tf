resource "google_pubsub_topic" "main" {
  for_each = toset(["base"])
  name     = "${var.prefix}-${each.key}"
  labels   = local.tags
}
