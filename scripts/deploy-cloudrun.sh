#!/usr/bin/env bash
set -euo pipefail

# One-command deploy of Puzzle Emon (Frontend + Co-op WebSockets) to GCP Cloud Run
# Usage: ./scripts/deploy-cloudrun.sh [PROJECT_ID] [REGION]

PROJECT_ID="${1:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${2:-asia-southeast1}"
SERVICE_NAME="puzzle-emon"

if [[ -z "$PROJECT_ID" ]]; then
  echo "Usage: ./scripts/deploy-cloudrun.sh <GCP_PROJECT_ID> [REGION]"
  echo "Example: ./scripts/deploy-cloudrun.sh my-gcp-project asia-southeast1"
  exit 1
fi

echo "Enabling required GCP APIs (Cloud Run, Cloud Build, Artifact Registry)..."
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  --project "$PROJECT_ID"

echo "Deploying $SERVICE_NAME to Cloud Run ($REGION)..."
gcloud run deploy "$SERVICE_NAME" \
  --source . \
  --project "$PROJECT_ID" \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --port 8080 \
  --memory 512Mi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 1 \
  --concurrency 80 \
  --timeout 3600 \
  --session-affinity \
  --update-env-vars "NODE_ENV=production"
