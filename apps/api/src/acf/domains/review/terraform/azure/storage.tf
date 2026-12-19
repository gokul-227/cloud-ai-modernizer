resource "azurerm_storage_account" "storage" {
  for_each                        = toset(["base"])
  name                            = "${var.prefix}${each.key}"
  location                        = var.region
  resource_group_name             = azurerm_resource_group.main.name
  tags                            = local.tags
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  allow_nested_items_to_be_public = false
}
