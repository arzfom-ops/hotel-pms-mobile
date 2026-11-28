import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { DemoEntry } from "@/components/auth/login-form";
import { getViewer } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const configured = isSupabaseConfigured();

  if (configured) {
    const viewer = await getViewer();
    if (viewer) redirect("/dashboard");
  }

  return (
    <AuthShell
      title="Create your property workspace"
      subtitle={
        configured
          ? "We create the property, its four default roles and make you the Owner."
          : "Supabase is not connected yet, so signup is disabled in demo mode."
      }
      footer={
        configured ? (
          <>
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-primary hover:underline">
              Sign in
            </Link>
          </>
        ) : (
          <>Add Supabase keys to .env.local to enable onboarding.</>
        )
      }
    >
      {configured ? <RegisterForm /> : <DemoEntry />}
    </AuthShell>
  );
}
