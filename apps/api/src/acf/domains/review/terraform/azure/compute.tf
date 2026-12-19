resource "azurerm_container_group" "compute" {
  for_each            = toset(["base"])
  name                = "${var.prefix}${each.key}"
  location            = var.region
  resource_group_name = azurerm_resource_group.main.name
  tags                = local.tags
  os_type             = "Linux"
  ip_address_type     = "None"
  container {
    name   = each.key
    image  = var.image
    cpu    = "1"
    memory = "2"
  }
}
