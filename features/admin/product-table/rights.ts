export const labels = {
  price: "Цены",
  stock: "Остатки",
  edit: "Карточки товаров",
  bulk: "Массовые изменения",
  undo: "Отмена правок",
};
export type Right = keyof typeof labels;
export const keys = Object.keys(labels) as Right[];
export type Rights = Record<Right, boolean>;
export const none: Rights = {
  price: false,
  stock: false,
  edit: false,
  bulk: false,
  undo: false,
};
export const full: Rights = {
  price: true,
  stock: true,
  edit: true,
  bulk: true,
  undo: true,
};
export function fieldRight(field: string): Right {
  if (["price", "compareAtPrice"].includes(field)) return "price";
  if (["stockQuantity", "inventoryStatus"].includes(field)) return "stock";
  return "edit";
}
export function isGroup(origin: string) {
  return [
    "Массовая правка",
    "Несколько строк",
    "Проверка базы",
    "Групповая правка",
    "Импорт Excel",
    "Импорт остатков",
  ].includes(origin);
}
export type Employee = {
  id: string;
  name: string;
  email: string;
  role: string;
  rights: Rights;
  version: string;
};
export type Grant = Pick<Employee, "id" | "rights" | "version">;
