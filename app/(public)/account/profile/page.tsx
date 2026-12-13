import { CheckCircle2, UserRound } from "lucide-react";

import {
  cancelEmailChangeAction,
  confirmEmailChangeAction,
  updateAccountProfileAction,
} from "@/app/(public)/account/profile/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SectionHeading } from "@/components/ui/section-heading";
import { isTechnicalClientEmail } from "@/features/admin/client-identity";
import { getAccountUser } from "@/lib/server/account-data";
import { getPendingEmailChange } from "@/lib/server/email-change";

export const dynamic = "force-dynamic";

type ProfilePageProps = {
  searchParams?: Promise<{
    status?: string;
    message?: string;
    debugCode?: string;
  }>;
};

export default async function ProfilePage({ searchParams }: ProfilePageProps) {
  const emptySearchParams: {
    status?: string;
    message?: string;
    debugCode?: string;
  } = {};
  const [user, params] = await Promise.all([
    getAccountUser(),
    searchParams ?? Promise.resolve(emptySearchParams),
  ]);

  if (!user) {
    return null;
  }

  const pendingEmail = await getPendingEmailChange(user.id).catch(() => null);
  const okStatus =
    params.status === "success" || params.status === "email-changed";

  // Кабинет заведён по телефону: технический адрес клиенту не показываем.
  const phoneAccount = isTechnicalClientEmail(user.email);

  return (
    <div className="space-y-4">
      <section className="rounded-[20px] border border-[color:var(--line)] bg-[var(--surface-strong)] p-5 sm:p-7">
        <div className="flex items-start gap-4">
          <div className="flex size-11 shrink-0 items-center justify-center bg-[var(--foreground)] text-[var(--background)]">
            <UserRound className="size-5" aria-hidden />
          </div>
          <SectionHeading
            title="Профиль"
            description="Актуальные данные используются в заказах, уведомлениях и для связи с менеджером."
            titleClassName="text-2xl sm:text-3xl"
            descriptionClassName="max-w-2xl text-sm leading-6"
          />
        </div>
      </section>

      {params.status && params.status !== "email-code" ? (
        <div
          className={
            okStatus
              ? "flex items-center gap-3 border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800"
              : "border border-red-300 bg-red-50 p-4 text-sm text-red-800"
          }
        >
          {okStatus ? (
            <>
              <CheckCircle2 className="size-5 shrink-0" aria-hidden />
              {params.status === "email-changed"
                ? "Почта подтверждена и сохранена."
                : "Данные профиля сохранены."}
            </>
          ) : (
            params.message || "Не удалось сохранить профиль."
          )}
        </div>
      ) : null}

      {pendingEmail ? (
        <form
          action={confirmEmailChangeAction}
          className="grid gap-4 border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900 sm:p-7"
        >
          <p>
            Остальные данные сохранены. Чтобы сменить почту, введите код из
            письма, которое мы отправили на <b>{pendingEmail.email}</b>. Пока
            код не введён, остаётся прежняя почта.
          </p>
          {params.debugCode ? (
            <p>Код для проверки: {params.debugCode}</p>
          ) : null}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="grid gap-2">
              <span className="font-medium">Код из письма</span>
              <Input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
              />
            </label>
            <Button type="submit" variant="accent" className="w-full sm:w-fit">
              Подтвердить почту
            </Button>
            <Button
              type="submit"
              variant="secondary"
              formAction={cancelEmailChangeAction}
              formNoValidate
              className="w-full sm:w-fit"
            >
              Не менять почту
            </Button>
          </div>
        </form>
      ) : null}

      <form
        action={updateAccountProfileAction}
        className="grid gap-5 border border-[color:var(--line)] bg-[var(--surface-strong)] p-5 sm:p-7"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <ProfileField
            label="Имя"
            name="firstName"
            value={user.firstName}
            required
          />
          <ProfileField label="Фамилия" name="lastName" value={user.lastName} />
          <ProfileField
            label="Телефон"
            name="phone"
            value={user.phone}
            type="tel"
          />
          <ProfileField
            label="Компания"
            name="companyName"
            value={user.companyName}
          />
          <ProfileField
            label={phoneAccount ? "Email (необязательно)" : "Email"}
            name="email"
            value={phoneAccount ? "" : user.email}
            type="email"
            required={!phoneAccount}
            className="md:col-span-2"
          />
        </div>

        <Button type="submit" variant="accent" className="w-full sm:w-fit">
          Сохранить изменения
        </Button>
      </form>
    </div>
  );
}

function ProfileField({
  label,
  name,
  value,
  type = "text",
  required = false,
  className = "",
}: {
  label: string;
  name: string;
  value: string | null;
  type?: string;
  required?: boolean;
  className?: string;
}) {
  return (
    <label className={`grid gap-2 ${className}`}>
      <span className="text-sm font-medium text-[var(--foreground)]">
        {label}
      </span>
      <Input
        name={name}
        type={type}
        defaultValue={value ?? ""}
        required={required}
        autoComplete={name}
      />
    </label>
  );
}
