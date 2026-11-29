import '@fontsource-variable/inter';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import AppLayout from '../../src/layouts/AppLayout.jsx';
import RoutePlaceholder from '../../src/pages/RoutePlaceholder.jsx';
import '../../src/styles/tokens.css';
import '../../src/styles/base.css';

const items = [
  { to: '/', label: 'Сьогодні', drawing: 'M2 9l8-7 8 7v9h-5v-6H7v6H2z' },
  {
    to: '/stock',
    label: 'Склад',
    drawing: 'M2 6l8-4 8 4v8l-8 4-8-4z M2 6l8 4 8-4 M10 10v8',
  },
  { to: '/receive', label: 'Прийом', drawing: 'M3 10h14 M10 3v14' },
  {
    to: '/shift',
    label: 'Зміна',
    drawing: 'M7 3H4v15h12V3h-3 M7 2h6v4H7z M7 11l2 2 4-4',
  },
  {
    to: '/purchase',
    label: 'Закупівля',
    drawing: 'M1 2h3l3 11h9l3-8H5 M8 17h1 M15 17h1',
  },
].map(({ drawing, ...item }) => ({
  ...item,
  icon: (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
    >
      <path d={drawing} />
    </svg>
  ),
}));

createRoot(document.getElementById('root')).render(
  <MemoryRouter>
    <Routes>
      <Route element={<AppLayout items={items} />}>
        {items.map(({ to, label }) => (
          <Route
            key={to}
            path={to}
            element={<RoutePlaceholder title={label} />}
          />
        ))}
      </Route>
    </Routes>
  </MemoryRouter>,
);
