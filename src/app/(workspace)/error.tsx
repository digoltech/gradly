"use client";

import { WorkspaceError } from "@/components/workspace-status";

export default function Error({ reset }: { reset: () => void }) {
  return <WorkspaceError reset={reset} home="/workspace" />;
}
