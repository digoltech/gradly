import { DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { loadEnvConfig } from "@next/env";
import { connectObjectStorage } from "../src/modules/files/neon-storage";

const scopes = {
  documents: new Set(["admissions", "lessons", "announcements", "college"]),
  projects: new Set(["assignments", "work"]),
};
const maxDeletes = 250;
const auditGrace = 7 * 24 * 60 * 60 * 1000;

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--apply"))
    throw new Error("Usage: npm run storage:cleanup [-- --apply]");
  const apply = args.includes("--apply"),
    cutoff = Date.now() - auditGrace;
  loadEnvConfig(process.cwd());
  const { client, buckets } = connectObjectStorage();
  try {
    for (const label of ["documents", "projects"] as const) {
      const Bucket = buckets[label];
      let token: string | undefined,
        pages = 0,
        found = 0,
        deleted = 0;
      do {
        const page = await client.send(
          new ListObjectsV2Command({
            Bucket,
            Prefix: "quarantine/",
            ContinuationToken: token,
            MaxKeys: 250,
          }),
          { abortSignal: AbortSignal.timeout(10000) },
        );
        token = page.NextContinuationToken;
        for (const item of page.Contents ?? []) {
          const Key = item.Key;
          if (
            !Key ||
            !Key.startsWith("quarantine/") ||
            !scopes[label].has(Key.split("/")[1]) ||
            !item.LastModified ||
            item.LastModified.getTime() >= cutoff
          )
            continue;
          found++;
          if (apply) {
            await client.send(new DeleteObjectCommand({ Bucket, Key }), {
              abortSignal: AbortSignal.timeout(10000),
            });
            deleted++;
          }
          if (found === maxDeletes) break;
        }
        pages++;
      } while (token && pages < 40 && found < maxDeletes);
      console.log(
        label +
          " · " +
          found +
          " eligible · " +
          deleted +
          " deleted" +
          (token ? " · More objects may remain" : ""),
      );
    }
  } finally {
    client.destroy();
  }
}
main().catch((error) => {
  console.error(
    "Quarantine inspection did not finish.",
    error instanceof Error ? error.name : "UnknownError",
  );
  process.exitCode = 1;
});
