"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SignOutIcon as LogOut } from "@phosphor-icons/react/dist/ssr/SignOut";
import { Button } from "@/components/ui/button";
import { authClient } from "./client";

export function SignOut() {
  const router = useRouter();
  const [state, setState] = useState<"ready" | "pending" | "error">("ready");
  return (
    <div>
      <Button
        variant="ghost"
        disabled={state === "pending"}
        onClick={async () => {
          setState("pending");
          try {
            const result = await authClient.signOut();
            if (result.error) {
              setState("error");
            } else {
              router.replace("/login");
            }
          } catch {
            setState("error");
          }
        }}
      >
        <LogOut aria-hidden="true" size={17} /> Sign out
      </Button>
      {state === "error" ? (
        <p className="text-xs text-destructive" role="alert">
          Sign-out failed. Try again.
        </p>
      ) : null}
    </div>
  );
}
