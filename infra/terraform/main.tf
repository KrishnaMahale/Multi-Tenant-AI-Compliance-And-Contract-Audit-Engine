terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

# -----------------------------------------------------------------------------
# Default VPC & Public Subnets (Zero NAT Gateways for Free-Tier Cost Safety)
# -----------------------------------------------------------------------------

data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
}

# -----------------------------------------------------------------------------
# Private S3 Bucket with CORS & 7-Day Lifecycle Expiration
# -----------------------------------------------------------------------------

resource "aws_s3_bucket" "documents" {
  bucket = var.s3_bucket_name
}

resource "aws_s3_bucket_public_access_block" "documents" {
  bucket                  = aws_s3_bucket.documents.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_cors_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["GET", "PUT", "HEAD"]
    allowed_origins = var.cors_allowed_origins
    expose_headers  = ["ETag"]
    max_age_seconds = 3600
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id

  rule {
    id     = "expire-documents-7d"
    status = "Enabled"

    expiration {
      days = 7
    }
  }
}

# -----------------------------------------------------------------------------
# SQS Queue + Dead-Letter Queue with Long Polling (20s)
# -----------------------------------------------------------------------------

resource "aws_sqs_queue" "audit_dlq" {
  name                      = "${var.project_name}-audit-dlq"
  message_retention_seconds = 1209600
}

resource "aws_sqs_queue" "audit_queue" {
  name                       = "${var.project_name}-audit-queue"
  receive_wait_time_seconds  = 20
  visibility_timeout_seconds = 300

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.audit_dlq.arn
    maxReceiveCount     = 3
  })
}

# -----------------------------------------------------------------------------
# Free-Tier PostgreSQL RDS (db.t4g.micro, 20 GB, SG-Restricted Public Access)
# -----------------------------------------------------------------------------

resource "aws_security_group" "postgres" {
  name        = "${var.project_name}-postgres-sg"
  description = "Restrict PostgreSQL port 5432 ingress"
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description = "PostgreSQL access"
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = var.allowed_db_cidr_blocks
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_db_instance" "postgres" {
  identifier             = "${var.project_name}-postgres"
  engine                 = "postgres"
  engine_version         = "16"
  instance_class         = "db.t4g.micro"
  allocated_storage      = 20
  db_name                = var.db_name
  username               = var.db_username
  password               = var.db_password
  publicly_accessible    = true
  vpc_security_group_ids = [aws_security_group.postgres.id]
  skip_final_snapshot    = true
}

# -----------------------------------------------------------------------------
# ECS Cluster & Fargate Spot Task Definitions (No NAT Gateways)
# -----------------------------------------------------------------------------

resource "aws_ecs_cluster" "main" {
  name = "${var.project_name}-cluster"
}

resource "aws_ecs_cluster_capacity_providers" "main" {
  cluster_name       = aws_ecs_cluster.main.name
  capacity_providers = ["FARGATE_SPOT", "FARGATE"]

  default_capacity_provider_strategy {
    capacity_provider = "FARGATE_SPOT"
    weight            = 1
  }
}

resource "aws_iam_role" "ecs_task_execution" {
  name = "${var.project_name}-ecs-execution-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "ecs-tasks.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "ecs_task_execution" {
  role       = aws_iam_role.ecs_task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_ecs_task_definition" "gateway_node" {
  family                   = "${var.project_name}-gateway-node"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "256"
  memory                   = "512"
  execution_role_arn       = aws_iam_role.ecs_task_execution.arn

  container_definitions = jsonencode([
    {
      name      = "gateway-node"
      image     = var.gateway_image
      essential = true
      portMappings = [
        {
          containerPort = 4000
          protocol      = "tcp"
        }
      ]
      environment = [
        { name = "NODE_ENV", value = "production" },
        { name = "PORT", value = "4000" },
        { name = "STORAGE_DRIVER", value = "s3" },
        { name = "S3_BUCKET_NAME", value = aws_s3_bucket.documents.bucket },
        { name = "QUEUE_DRIVER", value = "sqs" },
        { name = "SQS_QUEUE_URL", value = aws_sqs_queue.audit_queue.url }
      ]
    }
  ])
}

resource "aws_ecs_task_definition" "worker_python" {
  family                   = "${var.project_name}-worker-python"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "512"
  memory                   = "1024"
  execution_role_arn       = aws_iam_role.ecs_task_execution.arn

  container_definitions = jsonencode([
    {
      name      = "worker-python"
      image     = var.worker_image
      essential = true
      portMappings = [
        {
          containerPort = 8000
          protocol      = "tcp"
        }
      ]
      environment = [
        { name = "STORAGE_DRIVER", value = "s3" },
        { name = "S3_BUCKET_NAME", value = aws_s3_bucket.documents.bucket },
        { name = "QUEUE_DRIVER", value = "sqs" },
        { name = "SQS_QUEUE_URL", value = aws_sqs_queue.audit_queue.url }
      ]
    }
  ])
}
