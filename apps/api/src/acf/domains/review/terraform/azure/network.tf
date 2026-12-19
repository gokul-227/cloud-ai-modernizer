resource "azurerm_resource_group" "main" {
  name     = var.prefix
  location = var.region
  tags     = local.tags
}

resource "azurerm_virtual_network" "main" {
  name                = var.prefix
  location            = var.region
  resource_group_name = azurerm_resource_group.main.name
  address_space       = [var.network_range]
  tags                = local.tags
}
