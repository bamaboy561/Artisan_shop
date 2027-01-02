import type { NavItem } from "@/types/navigation";

export const companyName = "Artisan";

export const siteDescription =
  "Artisan - ЛДСП, МДФ, мебельные панели, фурнитура, распил и проектные заявки в Бишкеке.";

export const primaryNavigation: NavItem[] = [
  { href: "/interiors", label: "Интерьеры" },
  { href: "/catalog", label: "Каталог" },
  { href: "/calculator", label: "Калькулятор" },
  { href: "/konstruktor", label: "Конструктор" },
  { href: "/services", label: "Услуги" },
  { href: "/brands", label: "Бренды" },
  { href: "/about", label: "О компании" },
  { href: "/contacts", label: "Контакты" },
];

export const accountNavigation: NavItem[] = [
  {
    href: "/account",
    label: "Обзор",
    description: "Статусы, баллы и основная активность клиента.",
  },
  {
    href: "/account/orders",
    label: "Заказы",
    description: "Производство, готовность и выдача.",
  },
  {
    href: "/account/requests",
    label: "Заявки",
    description: "Расчет, консультации и распил.",
  },
  {
    href: "/account/projects",
    label: "Проекты",
    description: "Конструктор, Базис, SketchUp и PRO100.",
  },
  {
    href: "/account/favorites",
    label: "Избранное",
    description: "Сохраненные товары и подборки.",
  },
  {
    href: "/account/profile",
    label: "Профиль",
    description: "Контактные данные и настройки аккаунта.",
  },
];

export const adminNavigation: NavItem[] = [
  {
    href: "/admin",
    label: "Главная",
    description: "Очереди и показатели.",
  },
  {
    href: "/admin/launch",
    label: "Запуск",
    description: "Готовность production-контура.",
  },
  {
    href: "/admin/orders",
    label: "Заказы",
    description: "Производство и выдача.",
  },
  {
    href: "/admin/sales-floor",
    label: "Продажа в зале",
    description: "Планшет менеджера: клиент, товары и бонусы.",
  },
  {
    href: "/admin/requests",
    label: "Заявки",
    description: "Расчет и входящий поток.",
  },
  {
    href: "/admin/cutting",
    label: "Распил",
    description: "Очередь, файлы, карта и ведомость.",
  },
  {
    href: "/admin/cutting/report",
    label: "Отчёт по распилу",
    description: "Деньги по видам работ: распил, кромка, присадка, пазы.",
  },
  {
    href: "/admin/production",
    label: "Производство",
    description: "Станции, QR и этапы выполнения.",
  },
  {
    href: "/admin/production/board",
    label: "Доска распила",
    description: "Все заявки по этапам, сроки и проблемы.",
  },
  {
    href: "/admin/production/shift",
    label: "Моя смена",
    description: "Чек-лист приёмки и сдачи смены, неисправности.",
  },
  {
    href: "/admin/production/shifts",
    label: "Смены цеха",
    description: "Кто на смене, журнал фактов, итоги и работа станков.",
  },
  {
    href: "/admin/production/machines",
    label: "Станки и папки",
    description: "Какие заказы GibLab сейчас лежат в папках станков.",
  },
  {
    href: "/admin/categories",
    label: "Каталог",
    description: "Структура каталога.",
  },
  {
    href: "/admin/products",
    label: "Материалы",
    description: "Карточки и публикация.",
  },
  {
    href: "/admin/brands",
    label: "Бренды",
    description: "Поставщики и коллекции.",
  },
  {
    href: "/admin/users",
    label: "Клиенты",
    description: "Уровни, статусы и баллы.",
  },
  {
    href: "/admin/staff",
    label: "Сотрудники",
    description: "Аккаунты, роли и станции.",
  },
  {
    href: "/admin/loyalty",
    label: "Бонусы",
    description: "Правила уровней, начисления и 1C.",
  },
  {
    href: "/admin/price-trends",
    label: "Динамика цен",
    description: "Как менялись цены продаж по месяцам.",
  },
  {
    href: "/admin/promotions",
    label: "Акции",
    description: "Промо и механики.",
  },
  {
    href: "/admin/content",
    label: "Контент",
    description: "Страницы, баннеры и витрина.",
  },
  {
    href: "/admin/calculator",
    label: "Калькулятор",
    description: "Материалы, цены и форматы листов.",
  },
];

export const companyContacts = {
  phone: "+996 502 788 118",
  phoneTel: "+996502788118",
  email: "artisankyrgyzstan@yandex.ru",
  address: "г. Бишкек, ул. Кулатова 3/1",
  hours: "Пн-Пт 09:00-17:00",
  whatsapp: "https://wa.me/996502788118",
  telegram: "",
};

// Профили компании в соцсетях и справочниках: попадают в разметку
// Organization.sameAs, чтобы Google связал сайт с Instagram и картами.
export const companySocialProfiles = ["https://www.instagram.com/artisan_kg/"];

export type CompanyBranchSchedule = {
  // Days are 0-6 starting Sunday (matches Date.getDay()).
  days: number[];
  open: number; // hour (0-23, local Bishkek time)
  close: number; // hour (0-23, local Bishkek time)
};

export type CompanyBranch = {
  slug: string;
  name: string;
  address: string;
  hours: string;
  mapUrl: string;
  schedule: CompanyBranchSchedule[];
  services: string[];
};

const WEEKDAYS = [1, 2, 3, 4, 5];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export const companyBranches: CompanyBranch[] = [
  {
    slug: "main",
    name: "Главный филиал",
    address: "г. Бишкек, ул. Кулатова 3/1",
    hours: "Пн-Пт 09:00-17:00",
    mapUrl:
      "https://2gis.kg/bishkek/search/%D0%9A%D1%83%D0%BB%D0%B0%D1%82%D0%BE%D0%B2%D0%B0%203%2F1",
    schedule: [{ days: WEEKDAYS, open: 9, close: 17 }],
    services: ["Консультация", "Образцы", "Самовывоз"],
  },
  {
    slug: "stroypark",
    name: "Стройпарк",
    address: "г. Бишкек, ул. Кулатова 2",
    hours: "Ежедневно 09:00-18:00",
    mapUrl:
      "https://2gis.kg/bishkek/search/%D0%9A%D1%83%D0%BB%D0%B0%D1%82%D0%BE%D0%B2%D0%B0%202",
    schedule: [{ days: ALL_DAYS, open: 9, close: 18 }],
    services: ["Подбор декоров", "Образцы", "Розничный отпуск"],
  },
  {
    slug: "monolit",
    name: "Монолит",
    address: "г. Бишкек, ул. Льва Толстого 36к",
    hours: "Ежедневно 09:00-18:00",
    mapUrl:
      "https://2gis.kg/bishkek/search/%D0%9B%D1%8C%D0%B2%D0%B0%20%D0%A2%D0%BE%D0%BB%D1%81%D1%82%D0%BE%D0%B3%D0%BE%2036%D0%BA",
    schedule: [{ days: ALL_DAYS, open: 9, close: 18 }],
    services: ["Самовывоз", "Кромка", "Расходники"],
  },
];

export const purchaseTerms = {
  payment:
    "Оплата при получении заказа. Предоплата на сайте не нужна: менеджер позвонит, подтвердит наличие и итоговую сумму.",
  pickup: `Самовывоз: ${companyContacts.address}, ${companyContacts.hours}.`,
  delivery:
    "Заказ на сайте оформляется на самовывоз. Нужна доставка? Скажите менеджеру при подтверждении заказа, он назовёт стоимость.",
  bonus:
    "За покупки начисляются бонусные баллы, ими можно оплатить часть следующего заказа. На акционные товары бонусы не начисляются.",
};
