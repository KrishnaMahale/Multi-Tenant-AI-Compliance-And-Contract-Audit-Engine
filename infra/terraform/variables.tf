variable "aws_region" {
  description = "AWS region for deployment"
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Project prefix for resource naming"
  type        = string
  default     = "clauseguard"
}

variable "s3_bucket_name" {
  description = "Private S3 bucket name for policy and contract documents"
  type        = string
  default     = "clauseguard-documents"
}

variable "cors_allowed_origins" {
  description = "Allowed origins for S3 presigned URL CORS"
  type        = list(string)
  default     = ["http://localhost:3000"]
}

variable "db_name" {
  description = "PostgreSQL database name"
  type        = string
  default     = "compliance_audit"
}

variable "db_username" {
  description = "PostgreSQL master username"
  type        = string
  default     = "postgres"
}

variable "db_password" {
  description = "PostgreSQL master password"
  type        = string
  sensitive   = true
}

variable "allowed_db_cidr_blocks" {
  description = "CIDR blocks permitted to reach PostgreSQL port 5432"
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "gateway_image" {
  description = "Container image URI for gateway-node"
  type        = string
  default     = "public.ecr.aws/docker/library/node:22-alpine"
}

variable "worker_image" {
  description = "Container image URI for worker-python"
  type        = string
  default     = "public.ecr.aws/docker/library/python:3.11-slim"
}
