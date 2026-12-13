import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth/useAuth.js';
import { createStockEndpoints } from '../api/stockEndpoints.js';
import {
  createProductAdminEndpoints,
  productCategories as categoryLabels,
  productUnits as unitLabels,
} from '../api/productAdminEndpoints.js';
import ProductForm from './ProductForm.jsx';
import styles from './ProductsAdminPage.module.css';

const categoryChoices = [
  { value: null, label: 'Усі' },
  ...Object.entries(categoryLabels).map(([value, label]) => ({ value, label })),
];
const countFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
});
const balanceFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
});

function formatCount(value) {
  return countFormatter.format(value);
}
function formatBalance(value) {
  return balanceFormatter.format(value);
}
function formatUnit(unit) {
  return unitLabels[unit] ?? unit;
}
function formatCategory(category) {
  return categoryLabels[category] ?? category;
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

function ProductRow({ product, onEdit, onArchive, disabled }) {
  const mobileDetail = `${formatCategory(product.category)} · ${formatUnit(product.unit)} · ${product.supplierName}`;
  return (
    <tr className={styles.tableRow}>
      <td className={styles.productCell}>
        <span className={styles.productName}>{product.name}</span>
        <span className={styles.mobileDetail}>{mobileDetail}</span>
      </td>
      <td className={`${styles.desktopOnly} ${styles.mutedCell}`}>
        {formatCategory(product.category)}
      </td>
      <td className={`${styles.desktopOnly} ${styles.mutedCell}`}>
        {formatUnit(product.unit)}
      </td>
      <td className={`${styles.desktopOnly} ${styles.mutedCell}`}>
        {product.supplierName}
      </td>
      <td className={styles.actionsCell}>
        <button
          type="button"
          className={styles.editButton}
          aria-label={`Редагувати ${product.name}`}
          disabled={disabled}
          onClick={() => onEdit(product)}
        >
          Редагувати
        </button>
        <button
          type="button"
          className={styles.archiveButton}
          aria-label={`Архівувати ${product.name}`}
          disabled={disabled}
          onClick={(event) => onArchive(product, event.currentTarget)}
        >
          Архівувати
        </button>
      </td>
    </tr>
  );
}

export default function ProductsAdminPage() {
  const auth = useAuth();
  const requestFn = auth.protectedRequest ?? auth.request;
  const endpoints = useMemo(() => createStockEndpoints(requestFn), [requestFn]);
  const adminEndpoints = useMemo(
    () => createProductAdminEndpoints(requestFn),
    [requestFn],
  );
  const [creating, setCreating] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [created, setCreated] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [archived, setArchived] = useState(false);
  const [archivingProduct, setArchivingProduct] = useState(null);
  const [archiveMessage, setArchiveMessage] = useState('');
  const [archiveUncertain, setArchiveUncertain] = useState(false);
  const [archivePending, setArchivePending] = useState(false);
  const [state, setState] = useState({
    status: 'loading',
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(null);
  const catalogHeadingRef = useRef(null);
  const addProductRef = useRef(null);
  const returnFocus = useRef(null);
  const archiveLocked = useRef(false);
  const archiveCancelRef = useRef(null);
  const archiveTriggerRef = useRef(null);
  const archiveRestoreFocus = useRef(false);

  useLayoutEffect(() => {
    if (creating || editingProduct || !returnFocus.current) return;
    const target = returnFocus.current === 'add' ? addProductRef.current : null;
    returnFocus.current = null;
    (target ?? catalogHeadingRef.current)?.focus();
  }, [creating, editingProduct]);

  useEffect(() => {
    if (archivingProduct) {
      archiveCancelRef.current?.focus();
      return;
    }
    if (archiveRestoreFocus.current) {
      archiveRestoreFocus.current = false;
      archiveTriggerRef.current?.focus();
    }
  }, [archivingProduct]);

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

  function refreshCatalog() {
    returnFocus.current = 'catalog';
    setCreating(false);
    setEditingProduct(null);
    setSearch('');
    setCategory(null);
    handleRetry();
  }

  function handleCancel() {
    returnFocus.current = 'add';
    setCreating(false);
    setEditingProduct(null);
  }

  function handleCreated() {
    setCreated(true);
    refreshCatalog();
  }

  function handleUpdated() {
    setUpdated(true);
    refreshCatalog();
  }

  function handleEdit(product) {
    setUpdated(false);
    setEditingProduct(product);
  }

  function handleArchive(product, trigger) {
    setUpdated(false);
    setArchived(false);
    archiveTriggerRef.current = trigger ?? null;
    setArchiveMessage('');
    setArchiveUncertain(false);
    setArchivePending(false);
    setArchivingProduct(product);
  }

  function handleArchiveCancel() {
    if (archiveLocked.current || archiveUncertain) return;
    archiveRestoreFocus.current = true;
    setArchivingProduct(null);
    setArchiveMessage('');
    setArchiveUncertain(false);
  }

  function handleArchiveDialogKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      handleArchiveCancel();
    }
  }

  function handleArchiveCheckCatalog() {
    setArchivingProduct(null);
    setArchiveMessage('');
    setArchiveUncertain(false);
    refreshCatalog();
    catalogHeadingRef.current?.focus();
  }

  async function handleArchiveConfirm() {
    if (archiveLocked.current || archiveUncertain || !archivingProduct) return;
    const product = archivingProduct;
    archiveLocked.current = true;
    setArchivePending(true);
    setArchiveMessage('');
    let confirmed = false;
    try {
      await adminEndpoints.archiveProduct(product.id);
      confirmed = true;
    } catch (error) {
      if (error?.beforeDispatch) {
        setArchiveMessage('Не вдалося підготувати запит. Спробуйте ще раз.');
      } else if (error?.status === 403 || error?.code === 'CSRF_REJECTED') {
        setArchiveMessage(
          'Доступ заборонено або не вдалося підтвердити запит.',
        );
      } else if (error?.status === 404) {
        setArchiveMessage(
          'Продукт уже архівовано або не знайдено. Перевірте каталог.',
        );
      } else if (error?.status === 400 || error?.status === 415) {
        setArchiveMessage('Сервіс відхилив запит. Перевірте дані продукту.');
      } else if (error?.status !== 401) {
        setArchiveUncertain(true);
        setArchiveMessage(
          'Продукт міг бути архівований. Перевірте каталог перед новою спробою.',
        );
      }
    } finally {
      archiveLocked.current = false;
      setArchivePending(false);
    }
    if (confirmed) {
      setArchived(true);
      setArchivingProduct(null);
      setArchiveMessage('');
      setArchiveUncertain(false);
      refreshCatalog();
      catalogHeadingRef.current?.focus();
    }
  }

  function handleClearFilters() {
    setSearch('');
    setCategory(null);
    setState({ status: 'loading', data: null, error: null });
  }

  const data = state.data;
  const isEmpty = data !== null && data.totalCount === 0;
  const isNoMatches =
    data !== null && data.totalCount > 0 && data.items.length === 0;
  const hasFilters = search.trim() !== '' || category !== null;

  const searchIcon = (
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
  );

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.headerText}>
          <h1 ref={catalogHeadingRef} tabIndex={-1}>
            Продукти
          </h1>
          {data && (
            <p className={styles.subtitle}>
              {pluralCount(data.totalCount, [
                'продукт',
                'продукти',
                'продуктів',
              ])}
            </p>
          )}
        </div>
        {!creating && !editingProduct && state.status === 'ready' && (
          <button
            ref={addProductRef}
            type="button"
            className={styles.primaryButton}
            onClick={() => {
              setCreated(false);
              setUpdated(false);
              setArchived(false);
              setCreating(true);
            }}
          >
            Додати продукт
          </button>
        )}
      </div>

      {created && <p role="status">Продукт створено.</p>}
      {updated && <p role="status">Продукт оновлено.</p>}
      {archived && <p role="status">Продукт архівовано.</p>}
      {creating && (
        <ProductForm
          endpoints={adminEndpoints}
          onCancel={handleCancel}
          onCreated={handleCreated}
          onCheckCatalog={refreshCatalog}
        />
      )}
      {editingProduct && (
        <ProductForm
          key={editingProduct.id}
          product={editingProduct}
          endpoints={adminEndpoints}
          onCancel={handleCancel}
          onUpdated={handleUpdated}
          onCheckCatalog={refreshCatalog}
        />
      )}

      {archivingProduct && (
        <div className={styles.dialogBackdrop}>
          <div
            className={styles.dialogCard}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="archive-product-title"
            aria-describedby="archive-product-description"
            onKeyDown={handleArchiveDialogKeyDown}
          >
            <h2 id="archive-product-title">Архівувати продукт?</h2>
            <p id="archive-product-description">
              {`Продукт «${archivingProduct.name}» буде архівовано. Залишок: ${formatBalance(archivingProduct.currentStock)} ${formatUnit(archivingProduct.unit)}.`}
            </p>
            <p>
              Продукт більше не буде доступний для активного використання, але
              залишок, партії та історія руху збережуться без змін.
            </p>
            {archiveMessage && (
              <p className={styles.errorText} role="alert">
                {archiveMessage}
              </p>
            )}
            <div className={styles.formActions}>
              {archiveUncertain ? (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={handleArchiveCheckCatalog}
                >
                  Перевірити каталог
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    ref={archiveCancelRef}
                    className={styles.clearButton}
                    disabled={archivePending}
                    onClick={handleArchiveCancel}
                  >
                    Скасувати
                  </button>
                  <button
                    type="button"
                    className={styles.dangerButton}
                    disabled={archivePending}
                    onClick={() => void handleArchiveConfirm()}
                  >
                    Архівувати
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <div className={styles.filters}>
        <div className={styles.searchField}>
          <label className={styles.visuallyHidden} htmlFor="products-search">
            Пошук продукту
          </label>
          {searchIcon}
          <input
            id="products-search"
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
            <p className={styles.emptyMessage}>Немає продуктів</p>
          ) : isNoMatches ? (
            <div className={styles.statusBlock}>
              <p className={styles.emptyMessage}>Продуктів не знайдено</p>
              <button
                type="button"
                className={styles.clearButton}
                onClick={handleClearFilters}
              >
                Очистити фільтри
              </button>
            </div>
          ) : (
            <>
              <div className={styles.tableCard}>
                <div className={styles.tableScroll}>
                  <table className={styles.table} aria-label="Продукти">
                    <thead className={styles.tableHead}>
                      <tr>
                        <th scope="col">Продукт</th>
                        <th scope="col" className={styles.desktopOnly}>
                          Категорія
                        </th>
                        <th scope="col" className={styles.desktopOnly}>
                          Одиниця
                        </th>
                        <th scope="col" className={styles.desktopOnly}>
                          Постачальник
                        </th>
                        <th scope="col">Дії</th>
                      </tr>
                    </thead>
                    <tbody className={styles.tableBody}>
                      {data.items.map((product) => (
                        <ProductRow
                          key={product.id}
                          product={product}
                          onEdit={handleEdit}
                          onArchive={handleArchive}
                          disabled={
                            creating ||
                            editingProduct !== null ||
                            archivingProduct !== null
                          }
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              {hasFilters && (
                <button
                  type="button"
                  className={styles.clearButton}
                  onClick={handleClearFilters}
                >
                  Очистити фільтри
                </button>
              )}
            </>
          )}
          <p className={styles.shownTotal}>
            {`Показано ${formatCount(data.items.length)} з ${formatCount(data.totalCount)}`}
          </p>
        </>
      )}
    </div>
  );
}
