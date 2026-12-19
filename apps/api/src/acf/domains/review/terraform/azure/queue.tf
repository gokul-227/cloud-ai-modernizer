resource "azurerm_servicebus_namespace" "main" {
  name                = "${var.prefix}-messages"
  location            = var.region
  resource_group_name = azurerm_resource_group.main.name
  sku                 = "Standard"
  tags                = local.tags
}

# Queue tags are managed on the parent namespace.
resource "azurerm_servicebus_queue" "main" {
  for_each     = toset(["base"])
  name         = each.key
  namespace_id = azurerm_servicebus_namespace.main.id
}
