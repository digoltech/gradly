import { describe, expect, it, vi } from "vitest";
import { decryptEmail, encryptEmail } from "@/lib/crypto";
import { pageNumber } from "@/lib/pagination";
import {
  canAccessWorkspace,
  hasPermission,
  workspacePath,
} from "@/modules/auth/roles";
import {
  emailSchema,
  invitationPath,
  safeAuthDestination,
} from "@/modules/auth/schemas";

describe("F01 role and account boundaries", () => {
  it("routes applicants and explicitly granted staff to their own workspaces", () => {
    expect(workspacePath([])).toBe("/application/status");
    expect(workspacePath(["mentor"])).toBe("/mentor");
    expect(canAccessWorkspace(["mentor"], "admin")).toBe(false);
    expect(canAccessWorkspace([], "intern")).toBe(false);
    expect(hasPermission(["management"], "staff:manage")).toBe(false);
    expect(hasPermission(["admin"], "audit:read")).toBe(true);
  });

  it("normalizes email and accepts only a local invitation redirect", () => {
    expect(emailSchema.parse(" Ada@EXAMPLE.test ")).toBe("ada@example.test");
    expect(safeAuthDestination("//example.test")).toBe("/workspace");
    expect(safeAuthDestination("/\\example.test")).toBe("/workspace");
    expect(safeAuthDestination("/admin")).toBe("/workspace");
    const invitation = invitationPath("m".repeat(43));
    expect(safeAuthDestination(invitation)).toBe(invitation);
  });

  it("clamps list page numbers", () => {
    expect(pageNumber("-1")).toBe(1);
    expect(pageNumber("1e3")).toBe(1);
    expect(pageNumber("25000")).toBe(1000);
  });
});

describe("F19 email queue confidentiality", () => {
  it("encrypts sensitive queue payloads with a different nonce each time", () => {
    vi.stubEnv("APP_URL", "http://localhost:3000");
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
    vi.stubEnv("BETTER_AUTH_SECRET", "isolated-vitest-encryption-key-only");
    try {
      const payload = "private token";
      const sealed = encryptEmail(payload);
      expect(sealed).not.toBe(encryptEmail(payload));
      expect(decryptEmail(sealed)).toBe(payload);
      expect(() => decryptEmail(sealed.substring(5))).toThrow();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
