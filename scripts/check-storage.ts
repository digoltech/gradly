import { HeadBucketCommand } from "@aws-sdk/client-s3";
import { loadEnvConfig } from "@next/env";
import { ConfigurationError } from "../src/lib/env";
import { connectObjectStorage } from "../src/modules/files/neon-storage";

async function main() {
  loadEnvConfig(process.cwd(), true);
  const { client, buckets } = connectObjectStorage();
  try {
    const checks = await Promise.allSettled(
      Object.entries(buckets).map(async ([purpose, bucket]) => {
        await client.send(new HeadBucketCommand({ Bucket: bucket }), {
          abortSignal: AbortSignal.timeout(10_000),
        });
        console.log(`Neon Object Storage can access the ${purpose} bucket.`);
      }),
    );
    for (const [index, check] of checks.entries()) {
      if (check.status === "rejected") {
        console.error(
          `Neon Object Storage could not access the ${Object.keys(buckets)[index]} bucket.`,
        );
        process.exitCode = 1;
      }
    }
  } finally {
    client.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof ConfigurationError
      ? error.message
      : "Neon Object Storage check failed.",
  );
  process.exitCode = 1;
});
