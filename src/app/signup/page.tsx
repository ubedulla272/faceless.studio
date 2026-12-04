import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AuthForm } from "@/components/auth-form";

export default async function SignupPage() {
  if (await getSessionUser()) redirect("/app");
  return <AuthForm mode="signup" />;
}
