"use client";

import { ArrowRight } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/primitives";
import { inputClass } from "@/components/styles";
import { signIn } from "@/app/actions/auth";

export function LoginForm({ next }: { next?: string }) {
  return (
    <ActionForm action={signIn} submitLabel="Sign in" pendingLabel="Signing in…">
      <input type="hidden" name="next" value={next ?? "/dashboard"} />
      <Field label="Work email">
        <input
          className={inputClass}
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@hotel.id"
          required
        />
      </Field>
      <Field label="Password">
        <input
          className={inputClass}
          type="password"
          name="password"
          autoComplete="current-password"
          placeholder="••••••••"
          required
        />
      </Field>
    </ActionForm>
  );
}

export function DemoEntry() {
  return (
    <a
      href="/dashboard"
      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary-container px-4 text-label-lg text-on-primary shadow-sm transition hover:bg-primary active:scale-[0.99]"
    >
      Open the demo workspace
      <ArrowRight className="h-4 w-4" />
    </a>
  );
}
