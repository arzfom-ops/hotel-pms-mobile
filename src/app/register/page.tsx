import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { DemoEntry } from "@/components/auth/login-form";
import { getViewer } from "@/lib/auth";
import { TRIAL_DAYS } from "@/lib/billing";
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
      title="Daftar Hotel Baru"
      subtitle={
        configured
          ? `Buat workspace hotel Anda dalam 1 menit — gratis trial ${TRIAL_DAYS} hari, tanpa kartu kredit.`
          : "Supabase belum terhubung, jadi pendaftaran dinonaktifkan pada mode demo."
      }
      footer={
        configured ? (
          <>
            Sudah punya akun?{" "}
            <Link href="/login" className="font-semibold text-primary hover:underline">
              Login Partner
            </Link>
          </>
        ) : (
          <>Tambahkan kunci Supabase di .env.local untuk mengaktifkan pendaftaran.</>
        )
      }
    >
      {configured ? <RegisterForm /> : <DemoEntry />}
    </AuthShell>
  );
}
