"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import {
  signInAction,
  verifyLoginCodeAction,
  type LoginFormState,
} from "@/app/auth/actions";
import {
  loginCodeAction,
  type LoginCodeFormState,
} from "@/app/auth/login-code-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const initialState: LoginFormState = {};
const initialCodeState: LoginCodeFormState = {};

type LoginFormProps = {
  next: string;
};

type LoginMethod = "password" | "code";

const feedbackTone = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  info: "border-sky-200 bg-sky-50 text-sky-800",
  error: "border-rose-200 bg-rose-50 text-rose-700",
};

export function LoginForm({ next }: LoginFormProps) {
  const router = useRouter();
  const [method, setMethod] = useState<LoginMethod>("password");
  const [passwordState, formAction, pending] = useActionState(
    signInAction,
    initialState,
  );
  // Второй шаг входа для админки: код из Telegram.
  const [tfaState, tfaAction, tfaPending] = useActionState(
    verifyLoginCodeAction,
    initialState,
  );
  // Ответ на код из Telegram новее ответа на пароль, если он уже был.
  const [tfaRound, setTfaRound] = useState(0);
  const [seenPasswordState, setSeenPasswordState] = useState(passwordState);
  if (seenPasswordState !== passwordState) {
    setSeenPasswordState(passwordState);
    setTfaRound(0);
  }
  const state = tfaRound > 0 ? tfaState : passwordState;
  const [codeState, codeFormAction, codePending] = useActionState(
    loginCodeAction,
    initialCodeState,
  );
  const redirectTo =
    (state.success && state.redirectTo) ||
    (codeState.success && codeState.redirectTo) ||
    "";

  useEffect(() => {
    if (redirectTo) {
      router.push(redirectTo);
      router.refresh();
    }
  }, [router, redirectTo]);

  if (state.step === "code") {
    return (
      <form
        action={(formData) => {
          setTfaRound((value) => value + 1);
          return tfaAction(formData);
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
        <Button type="submit" variant="accent" disabled={tfaPending}>
          {tfaPending ? "Проверяем..." : "Войти"}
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
    <div className="mt-6 grid gap-4">
      <div
        role="tablist"
        aria-label="Способ входа"
        className="grid grid-cols-2 gap-1 rounded-2xl border border-[color:var(--line)] bg-[var(--surface)] p-1"
      >
        {(
          [
            ["password", "По паролю"],
            ["code", "Код на почту"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={method === value}
            onClick={() => setMethod(value)}
            className={`rounded-xl px-3 py-2 text-sm font-medium transition ${
              method === value
                ? "bg-[var(--surface-strong)] text-[var(--foreground)] shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {method === "password" ? (
        <form action={formAction} className="grid gap-4">
          <input type="hidden" name="next" value={next} />
          <label className="grid gap-2 text-sm text-[var(--foreground)]">
            Email или телефон
            <Input
              name="login"
              type="text"
              inputMode="email"
              placeholder="name@example.com или 0700 123 456"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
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
          <Link
            href="/forgot-password"
            className="justify-self-end text-sm font-medium text-[var(--muted)] hover:text-[var(--accent)]"
          >
            Забыли пароль?
          </Link>
          {state.message ? (
            <p
              className={`rounded-2xl border px-4 py-3 text-sm ${feedbackTone.error}`}
            >
              {state.message}
            </p>
          ) : null}
          <Button type="submit" variant="accent" disabled={pending}>
            {pending ? "Входим..." : "Войти"}
          </Button>
        </form>
      ) : (
        <form action={codeFormAction} className="grid gap-4">
          <input type="hidden" name="next" value={next} />
          {codeState.step === "code" && codeState.email ? (
            <>
              <input type="hidden" name="email" value={codeState.email} />
              <label className="grid gap-2 text-sm text-[var(--foreground)]">
                Код из письма
                <Input
                  name="code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="000000"
                  autoComplete="one-time-code"
                  autoFocus
                  required
                />
              </label>
              {codeState.debugCode ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  Локальный код для проверки:{" "}
                  <span className="font-mono text-base font-semibold tracking-[0.18em]">
                    {codeState.debugCode}
                  </span>
                </div>
              ) : null}
            </>
          ) : (
            <label className="grid gap-2 text-sm text-[var(--foreground)]">
              Email
              <Input
                name="email"
                type="email"
                placeholder="name@example.com"
                autoComplete="email"
                defaultValue={codeState.email}
                required
              />
            </label>
          )}

          {codeState.message ? (
            <p
              className={`rounded-2xl border px-4 py-3 text-sm ${
                feedbackTone[codeState.tone ?? "error"]
              }`}
            >
              {codeState.message}
            </p>
          ) : null}

          {codeState.step === "code" && codeState.email ? (
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <Button
                type="submit"
                name="intent"
                value="verify-code"
                variant="accent"
                disabled={codePending}
              >
                {codePending ? "Проверяем..." : "Войти"}
              </Button>
              <Button
                type="submit"
                name="intent"
                value="resend-code"
                variant="secondary"
                disabled={codePending}
                formNoValidate
              >
                Отправить код ещё раз
              </Button>
              <button
                type="submit"
                name="intent"
                value="change-email"
                className="text-left text-sm font-medium text-[var(--muted)] transition hover:text-[var(--foreground)] sm:col-span-2"
                disabled={codePending}
                formNoValidate
              >
                Другая почта
              </button>
            </div>
          ) : (
            <Button
              type="submit"
              name="intent"
              value="send-code"
              variant="accent"
              disabled={codePending}
            >
              {codePending ? "Отправляем..." : "Получить код"}
            </Button>
          )}
        </form>
      )}

      <p className="text-sm text-[var(--muted)]">
        Нет аккаунта?{" "}
        <Link
          href={`/register?next=${encodeURIComponent(next)}`}
          className="font-medium text-[var(--foreground)] transition hover:text-[var(--accent)]"
        >
          Создать личный кабинет
        </Link>
      </p>
    </div>
  );
}
