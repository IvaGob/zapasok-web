import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth/useAuth.js';
import { createStockEndpoints } from '../api/stockEndpoints.js';
import styles from './StockPage.module.css';

const unitLabels = { KG: 'кг', L: 'л', PCS: 'шт' };
const categoryLabels = {
  DAIRY: 'Молочка',
  COFFEE: 'Кава',
  BAKERY: 'Випічка',
  SYRUPS: 'Сиропи',
  PACKAGING: 'Упаковка',
  GROCERY: 'Бакалія',
};
const categoryChoices = [
  { value: null, label: 'Усі' },
  ...Object.entries(categoryLabels).map(([value, label]) => ({ value, label })),
];
const statusLabels = {
  OK: 'Норма',
  LOW: 'Мало',
  CRITICAL: 'Критично',
  EXPIRING: 'Спливає',
  EXPIRED: 'Прострочено',
};
const statusPillClasses = {
  OK: 'successPill',
  LOW: 'warningPill',
  EXPIRING: 'warningPill',
  CRITICAL: 'dangerPill',
  EXPIRED: 'dangerPill',
};
const daysToneClasses = {
  LOW: 'warning',
  EXPIRING: 'warning',
  CRITICAL: 'danger',
  EXPIRED: 'danger',
};
const numberFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
});
const countFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
});

function formatNumber(value) {
  return numberFormatter.format(value);
}
function formatCount(value) {
  return countFormatter.format(value);
}
function formatUnit(unit) {
  return unitLabels[unit] ?? unit;
}
function formatQuantity(value, unit) {
  return `${formatNumber(value)} ${formatUnit(unit)}`;
}
function formatDays(product) {
  return product.daysRemaining == null
    ? '—'
    : `${formatNumber(product.daysRemaining)} дн`;
}
function formatExpiryDate(dateString) {
  if (!dateString) return '—';
  const [year, month, day] = dateString.split('-');
  return `${day.padStart(2, '0')}.${month.padStart(2, '0')}.${year}`;
}
function pluralCount(value, [one, few, many]) {
  const formatted = formatCount(value);
  if (!Number.isInteger(value)) return `${formatted} ${few}`;
  if (value === 1) return `${formatted} ${one}`;
  const last = value % 10;
  const lastTwo = value % 100;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return `${formatted} ${few}`;
  }
  return `${formatted} ${many}`;
}

function ProductRow({ product }) {
  const daysTone = daysToneClasses[product.status];
  const mobileDetail = `${formatQuantity(product.currentStock, product.unit)} · вистачить на ${formatDays(product)}`;
  return (
    <tr className={styles.tableRow}>
      <td className={styles.productCell}>
        <Link className={styles.productLink} to={`/stock/${product.id}`}>
          {product.name}
        </Link>
        <span className={styles.mobileDetail}>{mobileDetail}</span>
      </td>
      <td className={`${styles.desktopOnly} ${styles.mutedCell}`}>
        {categoryLabels[product.category] ?? product.category}
      </td>
      <td className={styles.desktopOnly}>
        {formatQuantity(product.currentStock, product.unit)}
      </td>
      <td className={`${styles.desktopOnly} ${styles.mutedCell}`}>
        {formatQuantity(product.dailyConsumption, product.unit)}
      </td>
      <td
        className={`${styles.desktopOnly} ${styles.daysCell} ${daysTone ? styles[daysTone] : ''}`}
      >
        {formatDays(product)}
      </td>
      <td className={`${styles.desktopOnly} ${styles.mutedCell}`}>
        {formatExpiryDate(product.nearestExpiryDate)}
      </td>
      <td className={styles.statusCell}>
        <span
          className={`${styles.pill} ${styles[statusPillClasses[product.status]]}`}
        >
          {statusLabels[product.status]}
        </span>
      </td>
      <td className={styles.chevronCell}>
        <span aria-hidden="true">›</span>
      </td>
    </tr>
  );
}

export default function StockPage() {
  const auth = useAuth();
  const requestFn = auth.protectedRequest ?? auth.request;
  const endpoints = useMemo(() => createStockEndpoints(requestFn), [requestFn]);
  const [state, setState] = useState({
    status: 'loading',
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(null);

  useEffect(() => {
    const controller = new globalThis.AbortController();
    let active = true;
    endpoints
      .listProducts({
        search,
        category: category ?? undefined,
        signal: controller.signal,
      })
      .then((data) => {
        if (!active) return;
        setState({ status: 'ready', data, error: null });
      })
      .catch((error) => {
        if (!active) return;
        if (error?.name === 'AbortError') return;
        if (error?.status === 401) return;
        setState({ status: 'error', data: null, error });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, category, endpoints, search]);

  const denied =
    state.status === 'error' &&
    state.error &&
    (state.error.status === 403 || state.error.code === 'FORBIDDEN');

  function handleSearchChange(event) {
    setSearch(event.target.value);
    setState({ status: 'loading', data: null, error: null });
  }

  function handleCategoryChange(nextCategory) {
    if (nextCategory === category) return;
    setCategory(nextCategory);
    setState({ status: 'loading', data: null, error: null });
  }

  function handleRetry() {
    setState({ status: 'loading', data: null, error: null });
    setAttempt((value) => value + 1);
  }

  const data = state.data;
  const isEmpty = data !== null && data.totalCount === 0;
  const isNoMatches =
    data !== null && data.totalCount > 0 && data.items.length === 0;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.headerText}>
          <h1>Склад</h1>
          {data && (
            <p className={styles.subtitle}>
              {`${pluralCount(data.totalCount, ['продукт', 'продукти', 'продуктів'])} · ${pluralCount(data.attentionCount, ['потребує', 'потребують', 'потребують'])} уваги`}
            </p>
          )}
        </div>
        <Link to="/receive" className={styles.receiveLink}>
          <span aria-hidden="true">+</span>
          Надходження
        </Link>
      </div>

      <div className={styles.filters}>
        <div className={styles.searchField}>
          <label className={styles.visuallyHidden} htmlFor="stock-search">
            Пошук продукту
          </label>
          <svg
            className={styles.searchIcon}
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            focusable="false"
            aria-hidden="true"
          >
            <circle cx="9" cy="9" r="5.5" />
            <path d="m13.2 13.2 3.8 3.8" />
          </svg>
          <input
            id="stock-search"
            className={styles.searchInput}
            type="search"
            placeholder="Пошук продукту"
            value={search}
            onChange={handleSearchChange}
          />
        </div>
        <div
          className={styles.categoryGroup}
          role="group"
          aria-label="Категорія"
        >
          {categoryChoices.map((choice) => {
            const selected = category === choice.value;
            return (
              <button
                key={choice.label}
                type="button"
                className={`${styles.categoryButton}${
                  selected ? ` ${styles.categoryButtonActive}` : ''
                }`}
                aria-pressed={selected}
                onClick={() => handleCategoryChange(choice.value)}
              >
                {choice.label}
              </button>
            );
          })}
        </div>
      </div>

      {state.status === 'loading' && (
        <p role="status" className={styles.statusMessage}>
          Завантаження…
        </p>
      )}

      {denied && (
        <div className={styles.statusBlock}>
          <p role="alert" className={styles.errorText}>
            Доступ заборонено. У вас немає прав для перегляду цієї сторінки.
          </p>
        </div>
      )}

      {state.status === 'error' && !denied && (
        <div className={styles.statusBlock}>
          <p role="alert" className={styles.errorText}>
            Не вдалося завантажити дані. Спробуйте ще раз.
          </p>
          <button
            type="button"
            className={styles.retryButton}
            onClick={handleRetry}
          >
            Повторити
          </button>
        </div>
      )}

      {data && state.status === 'ready' && (
        <>
          {isEmpty ? (
            <p className={styles.emptyMessage}>На складі немає продуктів</p>
          ) : isNoMatches ? (
            <p className={styles.emptyMessage}>Продуктів не знайдено</p>
          ) : (
            <div className={styles.tableCard}>
              <div className={styles.tableScroll}>
                <table className={styles.table} aria-label="Продукти на складі">
                  <thead className={styles.tableHead}>
                    <tr>
                      <th scope="col">Продукт</th>
                      <th scope="col" className={styles.desktopOnly}>
                        Категорія
                      </th>
                      <th scope="col" className={styles.desktopOnly}>
                        Залишок
                      </th>
                      <th scope="col" className={styles.desktopOnly}>
                        Витрата / день
                      </th>
                      <th scope="col" className={styles.desktopOnly}>
                        Вистачить
                      </th>
                      <th scope="col" className={styles.desktopOnly}>
                        Найближчий термін
                      </th>
                      <th scope="col">Статус</th>
                    </tr>
                  </thead>
                  <tbody className={styles.tableBody}>
                    {data.items.map((product) => (
                      <ProductRow key={product.id} product={product} />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <p className={styles.shownTotal}>
            {`Показано ${formatCount(data.items.length)} з ${formatCount(data.totalCount)}`}
          </p>
        </>
      )}
    </div>
  );
}
