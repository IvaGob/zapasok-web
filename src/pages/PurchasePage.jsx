import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/useAuth.js';
import { createPurchaseEndpoints } from '../api/purchaseEndpoints.js';
import styles from './PurchasePage.module.css';

const unitLabels = { KG: 'кг', L: 'л', PCS: 'шт' };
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
function pluralDays(value) {
  const formatted = formatNumber(value);
  if (!Number.isInteger(value)) return `${formatted} дня`;
  if (value === 1) return `${formatted} день`;
  const last = value % 10;
  const lastTwo = value % 100;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return `${formatted} дні`;
  }
  return `${formatted} днів`;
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
function formatGeneratedAt(generatedAt) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(generatedAt);
  if (!match) return generatedAt;
  const [, datePart, hour, minute] = match;
  const dateLabel = new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
  }).format(new Date(`${datePart}T12:00:00Z`));
  return `${dateLabel} о ${hour}:${minute}`;
}

function SupplierCard({ supplier }) {
  return (
    <section className={styles.supplierCard} aria-label={supplier.supplierName}>
      <div className={styles.supplierHeader}>
        <h2 className={styles.supplierName}>{supplier.supplierName}</h2>
        <p className={styles.supplierMeta}>
          {`${supplier.phone} · везуть ${pluralDays(supplier.deliveryDays)}`}
        </p>
      </div>
      <ul className={styles.rows}>
        {supplier.items.map((item) => (
          <li key={item.productId} className={styles.row}>
            <span className={styles.itemText}>
              <span className={styles.productName}>{item.productName}</span>
              {item.urgent && (
                <span className={`${styles.pill} ${styles.dangerPill}`}>
                  Терміново
                </span>
              )}
            </span>
            <span className={styles.quantity}>
              {`${formatNumber(item.quantity)} ${formatUnit(item.unit)}`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function PurchasePage() {
  const auth = useAuth();
  const requestFn = auth.protectedRequest ?? auth.request;
  const endpoints = useMemo(
    () => createPurchaseEndpoints(requestFn),
    [requestFn],
  );
  const identityKey = `${auth.account?.username ?? ''}|${auth.role ?? ''}`;
  const [state, setState] = useState({
    status: 'loading',
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${identityKey}|${attempt}`;
  const [resetKey, setResetKey] = useState(requestKey);

  if (resetKey !== requestKey) {
    setResetKey(requestKey);
    setState({ status: 'loading', data: null, error: null });
  }

  useEffect(() => {
    const controller = new globalThis.AbortController();
    let active = true;
    endpoints
      .getPurchasePlan({ signal: controller.signal })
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
  }, [attempt, endpoints, identityKey]);

  const denied =
    state.status === 'error' &&
    state.error &&
    (state.error.status === 403 || state.error.code === 'FORBIDDEN');

  function handleRetry() {
    setAttempt((value) => value + 1);
  }

  const data = state.data;
  const isEmpty = data !== null && data.suppliers.length === 0;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.headerText}>
          <h1>Закупівля</h1>
          {data && state.status === 'ready' && (
            <p className={styles.subtitle}>
              {`Сформовано ${formatGeneratedAt(data.generatedAt)}`}
              <span className={styles.totals}>
                {` · ${pluralCount(data.suppliersCount, ['постачальник', 'постачальника', 'постачальників'])}, ${pluralCount(data.itemsCount, ['позиція', 'позиції', 'позицій'])}`}
              </span>
            </p>
          )}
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
            Спробувати ще раз
          </button>
        </div>
      )}

      {data && state.status === 'ready' && isEmpty && (
        <p className={styles.emptyMessage}>Закупівлі не потрібні</p>
      )}

      {data && state.status === 'ready' && !isEmpty && (
        <div className={styles.layout}>
          <div className={styles.groups}>
            {data.suppliers.map((supplier) => (
              <SupplierCard key={supplier.supplierId} supplier={supplier} />
            ))}
          </div>
          <aside
            className={styles.explanationCard}
            aria-label="Як рахується кількість"
          >
            <h2 className={styles.explanationTitle}>Як рахується кількість</h2>
            <p className={styles.explanationText}>
              витрата × (дні доставки + 7) − залишок, округлено до упаковки.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
