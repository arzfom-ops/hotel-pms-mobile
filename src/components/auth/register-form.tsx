"use client";

import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/primitives";
import { inputClass } from "@/components/styles";
import { signUp } from "@/app/actions/auth";

export function RegisterForm() {
  return (
    <ActionForm
      action={signUp}
      submitLabel="Create property workspace"
      pendingLabel="Creating workspace…"
      className="space-y-3"
    >
      <Field label="Your name">
        <input className={inputClass} name="fullName" autoComplete="name" placeholder="Rani Puspita" required />
      </Field>
      <Field label="Property name" hint="This becomes your tenant workspace.">
        <input
          className={inputClass}
          name="propertyName"
          placeholder="Hotel Melina Nusantara"
          required
        />
      </Field>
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
      <Field label="Password" hint="Minimum 8 characters.">
        <input
          className={inputClass}
          type="password"
          name="password"
          autoComplete="new-password"
          minLength={8}
          placeholder="••••••••"
          required
        />
      </Field>
    </ActionForm>
  );
}
