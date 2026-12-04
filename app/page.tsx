import { redirect } from "next/navigation";
import { PipkeepApp } from "@/components/PipkeepApp";
import { cloudEnabled } from "@/lib/cloud";
import { signedInUser } from "@/lib/auth";
export const dynamic = "force-dynamic";
export default async function Home() {
  if (cloudEnabled() && !await signedInUser()) redirect("/login");
  return <PipkeepApp cloud={cloudEnabled()} />;
}
