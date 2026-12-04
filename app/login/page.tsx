import { redirect } from "next/navigation";
import { cloudEnabled } from "@/lib/cloud";
import { signedInUser } from "@/lib/auth";
import { AuthForm } from "@/components/AuthForm";
export const dynamic = "force-dynamic";
export default async function Login() {
  if (!cloudEnabled()) redirect("/");
  if (await signedInUser()) redirect("/");
  return <AuthForm />;
}
