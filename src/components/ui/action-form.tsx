"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/app/actions/_context";
import { primaryButton } from "@/components/styles";

type ServerAction = (state: ActionState, formData: FormData) => Promise<ActionState>;

const initialState: ActionState = { ok: false, message: "" };

export function SubmitButton({
  label,
  pendingLabel,
  className = primaryButton,
  icon,
}: {
  label: string;
  pendingLabel?: string;
  className?: string;
  icon?: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {icon}
      {pending ? pendingLabel ?? "Working…" : label}
    </button>
  );
}

export function ActionMessage({ state }: { state: ActionState }) {
  if (!state.message) return null;
  return (
    <p
      role="status"
      className={`rounded-lg px-3 py-2 text-xs font-medium ${
        state.ok ? "bg-tertiary-fixed text-on-tertiary-fixed" : "bg-error-container text-on-error-container"
      }`}
    >
      {state.message}
    </p>
  );
}

export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel,
  submitIcon,
  className = "space-y-3",
  submitClassName,
  resetOnSuccess = false,
  onSuccess,
  hideMessage = false,
  confirmMessage,
}: {
  action: ServerAction;
  children?: ReactNode;
  submitLabel?: string;
  pendingLabel?: string;
  submitIcon?: ReactNode;
  className?: string;
  submitClassName?: string;
  resetOnSuccess?: boolean;
  onSuccess?: (state: ActionState) => void;
  hideMessage?: boolean;
  confirmMessage?: string;
}) {
  const [state, formAction] = useActionState(action, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state.message) return;
    if (state.ok && resetOnSuccess) formRef.current?.reset();
    if (state.ok && onSuccess) onSuccess(state);
  }, [state, resetOnSuccess, onSuccess]);

  return (
    <form
      ref={formRef}
      action={formAction}
      className={className}
      onSubmit={(event) => {
        if (confirmMessage && !window.confirm(confirmMessage)) event.preventDefault();
      }}
    >
      {children}
      {!hideMessage && <ActionMessage state={state} />}
      {submitLabel ? (
        <SubmitButton
          label={submitLabel}
          pendingLabel={pendingLabel}
          className={submitClassName ?? primaryButton}
          icon={submitIcon}
        />
      ) : null}
    </form>
  );
}
