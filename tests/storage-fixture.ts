// Keep signed URLs out of browser call logs when the provider cannot be reached.
export async function signedFixtureRequest(url: string, options?: RequestInit) {
  let lastStatus: number | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt)
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    try {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) return response;
      lastStatus = response.status;
      if (response.status < 500) break;
    } catch {
      // Retry transient transport failures without retaining the signed URL.
    }
  }
  throw new Error(
    lastStatus
      ? "Signed fixture request returned HTTP " + lastStatus + "."
      : "Signed fixture request could not reach object storage.",
  );
}

export async function putFixture(
  url: string,
  contentType: string,
  bytes: Buffer,
) {
  return signedFixtureRequest(url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: new Uint8Array(bytes),
  });
}
export async function getFixture(url: string) {
  return Buffer.from(await (await signedFixtureRequest(url)).arrayBuffer());
}
