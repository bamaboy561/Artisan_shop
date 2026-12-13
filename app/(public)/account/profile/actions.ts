"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  isTechnicalClientEmail,
  normalizeClientPhone,
} from "@/features/admin/client-identity";
import { verifySession } from "@/lib/auth/dal";
import { getDb, hasDatabaseUrl } from "@/lib/db";
import { findClientsByPhone } from "@/lib/server/client-phone-account";
import {
  clearPendingEmailChange,
  confirmEmailChange,
  startEmailChange,
} from "@/lib/server/email-change";

const profileSchema = z.object({
  firstName: z.string().trim().min(2, "Укажите имя.").max(80),
  lastName: z.string().trim().max(80),
  phone: z.string().trim().max(40),
  companyName: z.string().trim().max(160),
  // Клиент, зарегистрированный по телефону, может оставить почту пустой.
  email: z.union([
    z.literal(""),
    z.email("Укажите корректный email.").trim().toLowerCase(),
  ]),
});

export async function updateAccountProfileAction(formData: FormData) {
  const session = await verifySession("/login?next=/account/profile");

  if (!hasDatabaseUrl()) {
    redirect("/account/profile?status=error&message=База+данных+недоступна");
  }

  const parsed = profileSchema.safeParse({
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
    phone: formData.get("phone"),
    companyName: formData.get("companyName"),
    email: String(formData.get("email") ?? "").trim(),
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Проверьте данные.";
    redirect(
      `/account/profile?status=error&message=${encodeURIComponent(message)}`,
    );
  }

  const current = await getDb().user.findUnique({
    where: { id: session.userId },
    select: { email: true, phone: true },
  });
  const phoneAccount = isTechnicalClientEmail(current?.email);
  const fail = (message: string) =>
    redirect(
      `/account/profile?status=error&message=${encodeURIComponent(message)}`,
    );

  if (isTechnicalClientEmail(parsed.data.email)) {
    fail("Укажите корректный email.");
  }

  if (!parsed.data.email && !phoneAccount) {
    fail("Укажите корректный email.");
  }

  // Без почты вход только по номеру — номер оставлять пустым нельзя.
  if (phoneAccount && !parsed.data.email && !parsed.data.phone) {
    fail("Укажите номер телефона: по нему вы входите в кабинет.");
  }

  const currentEmail = current?.email ?? "";
  const wantedEmail = parsed.data.email || currentEmail;
  const emailChanged =
    wantedEmail.toLowerCase() !== currentEmail.toLowerCase();

  if (emailChanged) {
    const existingUser = await getDb().user.findFirst({
      where: {
        email: wantedEmail,
        NOT: { id: session.userId },
      },
      select: { id: true },
    });

    if (existingUser) {
      fail("Этот email уже используется.");
    }
  }

  // По номеру клиент входит в кабинет: чужой номер записать нельзя, иначе
  // хозяин номера перестанет входить по нему.
  const phone = normalizeClientPhone(parsed.data.phone);

  if (phone && phone !== normalizeClientPhone(current?.phone)) {
    const owners = await findClientsByPhone(phone);

    if (owners.some((owner) => owner.id !== session.userId)) {
      fail("Этот номер уже указан в другом кабинете. Напишите менеджеру.");
    }
  }

  await getDb().user.update({
    where: { id: session.userId },
    data: {
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName || null,
      phone: parsed.data.phone || null,
      companyName: parsed.data.companyName || null,
    },
  });

  // Почту меняем только после кода из письма на новый адрес.
  if (emailChanged) {
    const started = await startEmailChange(
      session.userId,
      wantedEmail,
      parsed.data.firstName,
    );

    revalidatePath("/account/profile");

    if (!started.ok) {
      fail(started.message);
    }

    const debug = started.ok && started.debugCode
      ? `&debugCode=${encodeURIComponent(started.debugCode)}`
      : "";
    redirect(`/account/profile?status=email-code${debug}`);
  }

  revalidatePath("/account");
  revalidatePath("/account/profile");
  redirect("/account/profile?status=success");
}

export async function confirmEmailChangeAction(formData: FormData) {
  const session = await verifySession("/login?next=/account/profile");

  if (!hasDatabaseUrl()) {
    redirect("/account/profile?status=error&message=База+данных+недоступна");
  }

  const code = String(formData.get("code") ?? "").slice(0, 20);
  const result = await confirmEmailChange(session.userId, code);

  revalidatePath("/account");
  revalidatePath("/account/profile");

  if (!result.ok) {
    redirect(
      `/account/profile?status=email-code-error&message=${encodeURIComponent(result.message)}`,
    );
  }

  redirect("/account/profile?status=email-changed");
}

export async function cancelEmailChangeAction() {
  const session = await verifySession("/login?next=/account/profile");

  if (hasDatabaseUrl()) {
    await clearPendingEmailChange(session.userId);
  }

  revalidatePath("/account/profile");
  redirect("/account/profile");
}
