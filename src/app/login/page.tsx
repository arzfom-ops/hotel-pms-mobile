import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { DemoEntry, LoginForm } from "@/components/auth/login-form";
import { getViewer } from "@/lib/auth";
import { TRIAL_DAYS } from "@/lib/billing";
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
      title={configured ? "Login Partner Hotel" : "Demo workspace"}
      subtitle={
        configured
          ? "Masuk dengan akun staf yang dibuat Owner hotel Anda."
          : "Supabase belum terhubung, jadi deployment ini berjalan dengan data demo."
      }
      footer={
        configured ? (
          <>
            Hotel baru?{" "}
            <Link href="/register" className="font-semibold text-primary hover:underline">
              Daftar Hotel Baru — Gratis Trial {TRIAL_DAYS} Hari
            </Link>
          </>
        ) : (
          <>Tambahkan NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY untuk go live.</>
        )
      }
    >
      {configured ? <LoginForm next={next} /> : <DemoEntry />}
    </AuthShell>
  );
}
