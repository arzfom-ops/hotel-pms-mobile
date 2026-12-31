import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { AdminLoginForm } from "@/components/admin/admin-login-form";
import { getPlatformAdmin } from "@/lib/platform-admin";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  const configured = isSupabaseConfigured();

  if (configured) {
    const admin = await getPlatformAdmin();
    if (admin) redirect("/admin");
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#0b1c30] px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15">
            <ShieldCheck className="h-5 w-5 text-white" strokeWidth={1.9} />
          </span>
          <div>
            <p className="text-label-sm uppercase tracking-[0.18em] text-white/40">Platform Console</p>
            <h1 className="text-headline-md text-white">Pemilik Sistem</h1>
          </div>
        </div>

        <div className="rounded-2xl bg-white/5 p-5 shadow-2xl ring-1 ring-white/10 backdrop-blur sm:p-7">
          <h2 className="text-headline-sm text-white">Login Admin Platform</h2>
          <p className="mt-1 text-body-sm text-white/50">
            Konsol ini khusus Pemilik Sistem untuk mengelola langganan seluruh hotel partner.
          </p>

          <div className="mt-5">
            {configured ? (
              <AdminLoginForm />
            ) : (
              <p className="rounded-xl bg-white/5 px-3 py-2 text-body-sm text-white/60">
                Supabase belum dikonfigurasi. Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY
                terlebih dahulu.
              </p>
            )}
          </div>
        </div>

        <p className="mt-5 text-center text-label-sm text-white/40">
          Partner hotel?{" "}
          <Link href="/login" className="font-semibold text-white/70 hover:text-white hover:underline">
            Login partner di sini
          </Link>
        </p>
      </div>
    </div>
  );
}
