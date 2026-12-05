"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import {
  signInAction,
  verifyLoginCodeAction,
  type LoginFormState,
} from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const initialState: LoginFormState = {};

type LoginFormProps = {
  next: string;
};

export function LoginForm({ next }: LoginFormProps) {
  const router = useRouter();
  const [passwordState, formAction, pending] = useActionState(
    signInAction,
    initialState,
  );
  const [codeState, codeAction, codePending] = useActionState(
    verifyLoginCodeAction,
    initialState,
  );
  // Ответ на код новее ответа на пароль, если он уже был.
  const [codeRound, setCodeRound] = useState(0);
  const [seenPasswordState, setSeenPasswordState] = useState(passwordState);
  if (seenPasswordState !== passwordState) {
    setSeenPasswordState(passwordState);
    setCodeRound(0);
  }
  const state = codeRound > 0 ? codeState : passwordState;

  useEffect(() => {
    if (state.success && state.redirectTo) {
      router.push(state.redirectTo);
      router.refresh();
    }
  }, [router, state.redirectTo, state.success]);

  if (state.step === "code") {
    return (
      <form
        action={(formData) => {
          setCodeRound((value) => value + 1);
          return codeAction(formData);
        }}
        className="mt-6 grid gap-4"
      >
        <p className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
          {state.message ?? "Введите код из Telegram."}
        </p>
        <label className="grid gap-2 text-sm text-[var(--foreground)]">
          Код из Telegram
          <Input
            name="code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="6 цифр"
            autoComplete="one-time-code"
            autoFocus
            required
          />
        </label>
        <Button type="submit" variant="accent" disabled={codePending}>
          {codePending ? "Проверяем..." : "Войти"}
        </Button>
        <button
          type="submit"
          name="intent"
          value="cancel"
          formNoValidate
          className="justify-self-start text-sm font-medium text-[var(--muted)] hover:text-[var(--accent)]"
        >
          Войти заново
        </button>
      </form>
    );
  }

  return (
    <form action={formAction} className="mt-6 grid gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="grid gap-2 text-sm text-[var(--foreground)]">
        Email
        <Input
          name="email"
          type="email"
          placeholder="name@example.com"
          autoComplete="email"
          required
        />
      </label>
      <label className="grid gap-2 text-sm text-[var(--foreground)]">
        Пароль
        <Input
          name="password"
          type="password"
          placeholder="Введите пароль"
          autoComplete="current-password"
          required
        />
      </label>
      <Link href="/forgot-password" className="justify-self-end text-sm font-medium text-[var(--muted)] hover:text-[var(--accent)]">
        Забыли пароль?
      </Link>
      {state.message ? (
        <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {state.message}
        </p>
      ) : null}
      <Button type="submit" variant="accent" disabled={pending}>
        {pending ? "Входим..." : "Войти"}
      </Button>
      <p className="text-sm text-[var(--muted)]">
        Нет аккаунта?{" "}
        <Link
          href={`/register?next=${encodeURIComponent(next)}`}
          className="font-medium text-[var(--foreground)] transition hover:text-[var(--accent)]"
        >
          Создать личный кабинет
        </Link>
      </p>
    </form>
  );
}
