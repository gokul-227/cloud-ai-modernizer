resource "aws_ecs_task_definition" "app" {
  for_each                 = toset(["base"])
  family                   = "${var.prefix}-${each.key}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "256"
  memory                   = "512"
  container_definitions    = jsonencode([{ name = each.key, image = var.image, essential = true }])
  tags                     = local.tags
}

resource "aws_ecs_cluster" "main" {
  name = var.prefix
  tags = local.tags
}

resource "aws_ecs_service" "app" {
  for_each        = aws_ecs_task_definition.app
  name            = "${var.prefix}-${each.key}"
  cluster         = aws_ecs_cluster.main.id
  task_definition = each.value.arn
  launch_type     = "FARGATE"
  desired_count   = 0
  tags            = local.tags

  network_configuration {
    subnets          = var.private_subnets
    assign_public_ip = false
  }
}
