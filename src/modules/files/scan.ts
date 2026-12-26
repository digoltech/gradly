import { createConnection } from "node:net";

export async function scanResume(
  bytes: Uint8Array,
): Promise<"clean" | "rejected"> {
  const host = process.env.CLAMAV_HOST;
  const port = Number(process.env.CLAMAV_PORT || 3310);
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Scanner is unavailable.");
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    const timer = setTimeout(
      () => socket.destroy(new Error("Scanner timed out.")),
      20000,
    );
    let reply = "";
    socket.on("error", reject);
    socket.on("close", () => {
      clearTimeout(timer);
      reject(new Error("Scanner closed without a result."));
    });
    socket.on("data", (chunk) => {
      reply += chunk.toString("utf8");
      if (reply.length > 1024) {
        socket.destroy(new Error("Invalid scanner response."));
        return;
      }
      if (!reply.includes("\0") && !reply.includes("\n")) return;
      const result = reply.trim().replace(/\0+$/, "").trim();
      if (result === "stream: OK") resolve("clean");
      else if (result.startsWith("stream: ") && result.endsWith(" FOUND"))
        resolve("rejected");
      else reject(new Error("Scanner returned an error."));
      socket.destroy();
    });
    socket.once("connect", () => {
      const length = Buffer.alloc(4);
      length.writeUInt32BE(bytes.byteLength);
      socket.write("zINSTREAM\0");
      socket.write(length);
      socket.write(bytes);
      socket.write(Buffer.alloc(4));
    });
  });
}
