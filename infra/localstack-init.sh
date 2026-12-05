#!/usr/bin/env bash
set -euo pipefail

echo "Initializing LocalStack S3 bucket and SQS queues..."

awslocal s3api create-bucket \
  --bucket clauseguard-documents \
  --region us-east-1 || true

awslocal s3api put-bucket-cors \
  --bucket clauseguard-documents \
  --cors-configuration '{
    "CORSRules": [
      {
        "AllowedHeaders": ["*"],
        "AllowedMethods": ["GET", "PUT", "HEAD"],
        "AllowedOrigins": ["http://localhost:3000", "http://localhost:4000"],
        "ExposeHeaders": ["ETag"],
        "MaxAgeSeconds": 3600
      }
    ]
  }'

DLQ_URL=$(awslocal sqs create-queue \
  --queue-name clauseguard-audit-dlq \
  --query 'QueueUrl' \
  --output text)

DLQ_ARN=$(awslocal sqs get-queue-attributes \
  --queue-url "$DLQ_URL" \
  --attribute-names QueueArn \
  --query 'Attributes.QueueArn' \
  --output text)

awslocal sqs create-queue \
  --queue-name clauseguard-audit-queue \
  --attributes "{
    \"ReceiveMessageWaitTimeSeconds\": \"20\",
    \"VisibilityTimeout\": \"300\",
    \"RedrivePolicy\": \"{\\\"deadLetterTargetArn\\\":\\\"${DLQ_ARN}\\\",\\\"maxReceiveCount\\\":\\\"3\\\"}\"
  }"

echo "LocalStack initialization complete."
