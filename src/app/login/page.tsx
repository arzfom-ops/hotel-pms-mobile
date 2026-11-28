import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { DemoEntry, LoginForm } from "@/components/auth/login-form";
import { getViewer } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const configured = isSupabaseConfigured();

  if (configured) {
    const viewer = await getViewer();
    if (viewer) redirect(next && next.startsWith("/") ? next : "/dashboard");
  }

  return (
    <AuthShell
      title={configured ? "Sign in to your shift" : "Demo workspace"}
      subtitle={
        configured
          ? "Use the staff account your Owner created for you."
          : "Supabase is not connected yet, so this deployment runs on seeded demo data."
      }
      footer={
        configured ? (
          <>
            New hotel?{" "}
            <Link href="/register" className="font-semibold text-primary hover:underline">
              Create a property workspace
            </Link>
          </>
        ) : (
          <>Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to go live.</>
        )
      }
    >
      {configured ? <LoginForm next={next} /> : <DemoEntry />}
    </AuthShell>
  );
}
