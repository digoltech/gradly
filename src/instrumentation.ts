export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build" &&
    process.env.DATABASE_URL
  ) {
    const { warmDatabase } = await import("./db");
    try {
      await warmDatabase();
    } catch {
      console.error(
        "Database startup warmup failed. Requests will retry the database connection.",
      );
    }
  }
}
