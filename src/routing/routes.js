// Route entry path pattern, Ukrainian placeholder label and access classification
// follow specs/001-frontend-foundation/data-model.md and the routing diagram.
// Optional navigation implements Route entry.navigation visibility in the data model.
const box = 'M2 6l8-4 8 4v8l-8 4-8-4z M2 6l8 4 8-4 M10 10v8';

export const routes = {
  public: [
    { path: '/login', label: 'Вхід' },
    { path: '/forgot-password', label: 'Забули пароль' },
    { path: '/forgot-password/sent', label: 'Лист надіслано' },
    { path: '/reset-password', label: 'Новий пароль' },
    { path: '/reset-password/done', label: 'Пароль змінено' },
  ],
  authenticated: [
    {
      path: '/',
      label: 'Сьогодні',
      navigation: { drawing: 'M2 9l8-7 8 7v9h-5v-6H7v6H2z' },
    },
    { path: '/stock', label: 'Склад', navigation: { drawing: box } },
    { path: '/stock/:id', label: 'Продукт' },
    {
      path: '/receive',
      label: 'Надходження',
      navigation: { mobileLabel: 'Прийом', drawing: 'M3 10h14 M10 3v14' },
    },
    {
      path: '/shift',
      label: 'Закриття зміни',
      navigation: {
        mobileLabel: 'Зміна',
        drawing: 'M7 3H4v15h12V3h-3 M7 2h6v4H7z M7 11l2 2 4-4',
      },
    },
  ],
  owner: [
    {
      path: '/purchase',
      label: 'Закупівля',
      navigation: { drawing: 'M1 2h3l3 11h9l3-8H5 M8 17h1 M15 17h1' },
    },
    {
      path: '/products',
      label: 'Продукти',
      navigation: { administration: true, drawing: box },
    },
    {
      path: '/suppliers',
      label: 'Постачальники',
      navigation: {
        administration: true,
        drawing: 'M2 4h10v11H2z M12 8h3l3 4v3h-6 M6 17h1 M15 17h1',
      },
    },
  ],
};

export function navigationFor(role) {
  const allowed = {
    Employee: routes.authenticated,
    Owner: [...routes.authenticated, ...routes.owner],
  };
  if (role !== 'Employee' && role !== 'Owner') return [];

  return allowed[role].flatMap(({ path, label, navigation }) =>
    navigation ? [{ to: path, label, ...navigation }] : [],
  );
}
