export type AccountContact = {
  name: string;
  phone: string;
  email: string;
};

/** Хватает ли данных кабинета, чтобы не показывать поля имени и телефона. */
export function isAccountContactComplete(
  contact: AccountContact | null | undefined,
): contact is AccountContact {
  return Boolean(
    contact &&
    contact.name.trim().length >= 2 &&
    contact.phone.replace(/\D/g, "").length >= 9,
  );
}
