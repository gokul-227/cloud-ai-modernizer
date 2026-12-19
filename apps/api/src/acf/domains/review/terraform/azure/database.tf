resource "azurerm_postgresql_flexible_server" "database" {
  for_each                      = toset(["base"])
  name                          = "${var.prefix}${each.key}"
  location                      = var.region
  resource_group_name           = azurerm_resource_group.main.name
  tags                          = local.tags
  version                       = "16"
  administrator_login           = var.db_user
  administrator_password        = var.database_password
  sku_name                      = var.db_size
  public_network_access_enabled = false
}
