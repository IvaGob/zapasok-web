// Route entry path pattern, Ukrainian placeholder label and access classification
// follow specs/001-frontend-foundation/data-model.md and the routing diagram.
export const routes = {
  public: [
    { path: '/login', label: 'Вхід' },
    { path: '/forgot-password', label: 'Забули пароль' },
    { path: '/forgot-password/sent', label: 'Лист надіслано' },
    { path: '/reset-password', label: 'Новий пароль' },
    { path: '/reset-password/done', label: 'Пароль змінено' },
  ],
  authenticated: [
    { path: '/', label: 'Сьогодні' },
    { path: '/stock', label: 'Склад' },
    { path: '/stock/:id', label: 'Продукт' },
    { path: '/receive', label: 'Надходження' },
    { path: '/shift', label: 'Закриття зміни' },
  ],
  owner: [
    { path: '/purchase', label: 'Закупівля' },
    { path: '/products', label: 'Продукти' },
    { path: '/suppliers', label: 'Постачальники' },
  ],
};
