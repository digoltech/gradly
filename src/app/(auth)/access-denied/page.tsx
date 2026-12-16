import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";

export default function AccessDenied() {
  return <>
    <PageHeader title="Access required" description="Open the workspace assigned to your Gradly account." />
    <Button asChild><Link href="/workspace">Go to my workspace</Link></Button>
  </>;
}
