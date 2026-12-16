import { S3Client } from "@aws-sdk/client-s3";
import { storageConfig } from "@/lib/env";

export function connectObjectStorage() {
  const { endpoint, region, credentials, buckets } = storageConfig();
  return {
    buckets,
    client: new S3Client({
      endpoint,
      region,
      credentials,
      forcePathStyle: true,
      requestChecksumCalculation: "WHEN_REQUIRED",
    }),
  };
}
