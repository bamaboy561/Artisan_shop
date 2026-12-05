import { normalizeClientPhone } from "@/features/admin/client-identity";

// Клиент входит и регистрируется по почте или по номеру телефона. Строка с
// «@» — почта, иначе пробуем прочитать номер (0700…, 700…, +996 700…).
export type LoginIdentifier =
  | { kind: "email"; email: string }
  | { kind: "phone"; phone: string };

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseLoginIdentifier(
  raw: string | null | undefined,
): LoginIdentifier | null {
  const value = (raw ?? "").trim();

  if (!value || value.length > 254) {
    return null;
  }

  if (value.includes("@")) {
    const email = value.toLowerCase();
    return emailPattern.test(email) ? { kind: "email", email } : null;
  }

  // В номере допустимы только цифры, пробелы, скобки, дефисы и «+».
  if (!/^[\d\s()+-]+$/.test(value)) {
    return null;
  }

  const phone = normalizeClientPhone(value);
  return phone ? { kind: "phone", phone } : null;
}

export function formatClientPhone(normalizedPhone: string) {
  return `+${normalizedPhone}`;
}
