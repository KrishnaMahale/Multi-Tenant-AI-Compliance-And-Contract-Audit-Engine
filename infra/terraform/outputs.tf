output "s3_bucket_name" {
  description = "Name of the private documents S3 bucket"
  value       = aws_s3_bucket.documents.bucket
}

output "sqs_audit_queue_url" {
  description = "URL of the SQS audit job queue"
  value       = aws_sqs_queue.audit_queue.url
}

output "sqs_audit_dlq_url" {
  description = "URL of the SQS dead-letter queue"
  value       = aws_sqs_queue.audit_dlq.url
}

output "rds_endpoint" {
  description = "PostgreSQL RDS endpoint"
  value       = aws_db_instance.postgres.endpoint
}

output "ecs_cluster_arn" {
  description = "ARN of the ECS Fargate Spot cluster"
  value       = aws_ecs_cluster.main.arn
}
