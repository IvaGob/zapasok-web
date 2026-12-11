import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useAuth } from '../auth/useAuth.js';
import { createStockEndpoints } from '../api/stockEndpoints.js';
import styles from './ProductPage.module.css';

const unitLabels = { KG: 'кг', L: 'л', PCS: 'шт' };
const categoryLabels = {
  DAIRY: 'Молочка',
  COFFEE: 'Кава',
  BAKERY: 'Випічка',
  SYRUPS: 'Сиропи',
  PACKAGING: 'Упаковка',
  GROCERY: 'Бакалія',
};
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
const statusToneClasses = {
  OK: 'success',
  LOW: 'warning',
  EXPIRING: 'warning',
  CRITICAL: 'danger',
  EXPIRED: 'danger',
};
const movementLabels = {
  RECEIVED: 'Надійшло',
  USED: 'Використано',
  SPOILED: 'Зіпсовано',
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
function formatDaysLeft(daysRemaining) {
  return daysRemaining == null ? '—' : `${formatNumber(daysRemaining)} дн`;
}
function formatCalendarDate(dateString) {
  if (!dateString) return '—';
  const parts = dateString.split('-');
  if (parts.length !== 3) return dateString;
  const [year, month, day] = parts;
  return `${day.padStart(2, '0')}.${month.padStart(2, '0')}.${year}`;
}
function formatMovementTimestamp(createdAt) {
  const [datePart, timePart] = String(createdAt).split('T');
  const dateText = formatCalendarDate(datePart);
  if (!timePart) return dateText;
  return `${dateText}, ${timePart.slice(0, 5)}`;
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
function formatDeliveryDays(deliveryDays) {
  return pluralCount(deliveryDays, ['день', 'дні', 'днів']);
}
function balanceFillPercent(remainingQuantity, initialQuantity) {
  if (
    !Number.isFinite(remainingQuantity) ||
    !Number.isFinite(initialQuantity) ||
    initialQuantity <= 0
  ) {
    return null;
  }
  const percent = (remainingQuantity / initialQuantity) * 100;
  return Math.min(100, Math.max(0, percent));
}
function parseProductId(rawId) {
  if (typeof rawId !== 'string' || !/^-?\d+$/.test(rawId)) return null;
  const parsed = Number(rawId);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function BatchItem({ batch, unit }) {
  const fillPercent = balanceFillPercent(
    batch.remainingQuantity,
    batch.initialQuantity,
  );
  const pillClass = statusPillClasses[batch.status];
  const toneClass = statusToneClasses[batch.status];
  return (
    <li className={styles.batchItem}>
      <div className={styles.itemHeader}>
        <span className={styles.mutedText}>
          Отримано{' '}
          <time dateTime={batch.receivedDate}>
            {formatCalendarDate(batch.receivedDate)}
          </time>
        </span>
        <span
          className={`${styles.pill}${pillClass ? ` ${styles[pillClass]}` : ''}`}
        >
          {statusLabels[batch.status] ?? batch.status}
        </span>
      </div>
      <p className={styles.balanceText}>
        {`${formatQuantity(batch.remainingQuantity, unit)} з ${formatQuantity(batch.initialQuantity, unit)}`}
      </p>
      <div className={styles.barTrack} aria-hidden="true">
        {fillPercent !== null && (
          <div
            className={`${styles.barFill}${toneClass ? ` ${styles[toneClass]}` : ''}`}
            style={{ width: `${fillPercent}%` }}
          />
        )}
      </div>
      <p className={styles.expiryText}>
        Термін до:{' '}
        {batch.expiryDate ? (
          <time dateTime={batch.expiryDate}>
            {formatCalendarDate(batch.expiryDate)}
          </time>
        ) : (
          '—'
        )}
      </p>
    </li>
  );
}

function MovementItem({ movement, unit }) {
  return (
    <li className={styles.movementItem}>
      <div className={styles.itemHeader}>
        <span className={styles.movementType}>
          {movementLabels[movement.type] ?? movement.type}
        </span>
        <span className={styles.movementQuantity}>
          {formatQuantity(movement.quantity, unit)}
        </span>
      </div>
      <p className={styles.movementMeta}>
        <time dateTime={movement.createdAt}>
          {formatMovementTimestamp(movement.createdAt)}
        </time>
        <span aria-hidden="true">{' · '}</span>
        <span>{movement.performedBy}</span>
      </p>
    </li>
  );
}

export default function ProductPage() {
  const { id: rawId } = useParams();
  const productId = parseProductId(rawId);
  const isValidId = productId !== null;
  const auth = useAuth();
  const requestFn = auth.protectedRequest ?? auth.request;
  const endpoints = useMemo(() => createStockEndpoints(requestFn), [requestFn]);
  const [state, setState] = useState({
    requestedId: null,
    status: 'loading',
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isValidId) return undefined;
    const controller = new globalThis.AbortController();
    let active = true;
    endpoints
      .getProduct(productId, { signal: controller.signal })
      .then((data) => {
        if (!active) return;
        setState({
          requestedId: productId,
          status: 'ready',
          data,
          error: null,
        });
      })
      .catch((error) => {
        if (!active) return;
        if (error?.name === 'AbortError') return;
        if (error?.status === 401) return;
        setState({
          requestedId: productId,
          status: 'error',
          data: null,
          error,
        });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, endpoints, isValidId, productId]);

  const isCurrent = state.requestedId === productId;
  const status = !isValidId ? 'error' : !isCurrent ? 'loading' : state.status;
  const data = status === 'ready' && isCurrent ? state.data : null;
  const denied =
    status === 'error' &&
    state.error &&
    (state.error.status === 403 || state.error.code === 'FORBIDDEN');
  const missing =
    !isValidId || (status === 'error' && state.error?.status === 404);
  const failed = status === 'error' && !denied && !missing;

  function handleRetry() {
    setState({
      requestedId: productId,
      status: 'loading',
      data: null,
      error: null,
    });
    setAttempt((value) => value + 1);
  }

  const pillClass = data ? statusPillClasses[data.status] : undefined;

  return (
    <div className={styles.page}>
      <Link to="/stock" className={styles.backLink}>
        <span aria-hidden="true">‹</span>
        Склад
      </Link>
      <h1>{data ? data.name : 'Продукт'}</h1>

      {status === 'loading' && (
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

      {missing && status !== 'loading' && (
        <div className={styles.statusBlock}>
          <p role="alert" className={styles.errorText}>
            Продукт не знайдено. Скористайтеся посиланням «Склад», щоб
            повернутися до списку продуктів.
          </p>
        </div>
      )}

      {failed && (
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

      {data && (
        <>
          <div className={styles.metaLine}>
            <p className={styles.subtitle}>
              <span>{categoryLabels[data.category] ?? data.category}</span>
              <span aria-hidden="true">{' · '}</span>
              <span>{data.supplier.name}</span>
              <span aria-hidden="true">{' · '}</span>
              <span>Доставка: </span>
              <span>{formatDeliveryDays(data.supplier.deliveryDays)}</span>
            </p>
            <span
              className={`${styles.pill}${pillClass ? ` ${styles[pillClass]}` : ''}`}
            >
              {statusLabels[data.status] ?? data.status}
            </span>
          </div>

          <dl className={styles.measures}>
            <div className={styles.measureCard}>
              <dt className={styles.measureLabel}>Залишок</dt>
              <dd className={styles.measureValue}>
                {formatQuantity(data.currentStock, data.unit)}
              </dd>
            </div>
            <div className={styles.measureCard}>
              <dt className={styles.measureLabel}>Витрата / день</dt>
              <dd className={styles.measureValue}>
                {formatQuantity(data.dailyConsumption, data.unit)}
              </dd>
            </div>
            <div className={styles.measureCard}>
              <dt className={styles.measureLabel}>Вистачить</dt>
              <dd className={styles.measureValue}>
                {formatDaysLeft(data.daysRemaining)}
              </dd>
            </div>
          </dl>

          <div className={styles.sections}>
            <section aria-labelledby="product-batches-title">
              <h2 id="product-batches-title" className={styles.sectionTitle}>
                Партії
              </h2>
              {data.batches.length === 0 ? (
                <p className={styles.emptyMessage}>Партій немає</p>
              ) : (
                <ul className={styles.list}>
                  {data.batches.map((batch) => (
                    <BatchItem key={batch.id} batch={batch} unit={data.unit} />
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="product-movements-title">
              <h2 id="product-movements-title" className={styles.sectionTitle}>
                Останні рухи
              </h2>
              {data.recentMovements.length === 0 ? (
                <p className={styles.emptyMessage}>Останніх рухів немає</p>
              ) : (
                <ul className={styles.list}>
                  {data.recentMovements.map((movement) => (
                    <MovementItem
                      key={movement.id}
                      movement={movement}
                      unit={data.unit}
                    />
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
