import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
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

function csvFilename(generatedAt) {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(generatedAt ?? '');
  return match ? `purchase-${match[1]}.csv` : 'purchase.csv';
}

const copyIcon = (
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
    aria-hidden="true"
  >
    <rect x="6" y="6" width="11" height="12" rx="2" />
    <path d="M14 6V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h1" />
  </svg>
);

const downloadIcon = (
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
    aria-hidden="true"
  >
    <path d="M10 3v10" />
    <path d="m6 9.5 4 4 4-4" />
    <path d="M4 17h12" />
  </svg>
);

const printIcon = (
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
    aria-hidden="true"
  >
    <path d="M5 7V3.5h10V7" />
    <rect x="3" y="7" width="14" height="8" rx="1.5" />
    <path d="M5.5 13h9v4h-9z" />
  </svg>
);

function SupplierCard({ supplier, onCopy, copyDisabled }) {
  return (
    <section className={styles.supplierCard} aria-label={supplier.supplierName}>
      <div className={styles.supplierHeader}>
        <div className={styles.supplierHeaderText}>
          <h2 className={styles.supplierName}>{supplier.supplierName}</h2>
          <p className={styles.supplierMeta}>
            {`${supplier.phone} · везуть ${pluralDays(supplier.deliveryDays)}`}
          </p>
        </div>
        <button
          type="button"
          className={styles.copyIconButton}
          aria-label={`Скопіювати текст для постачальника ${supplier.supplierName}`}
          disabled={copyDisabled}
          onClick={() =>
            onCopy(supplier.formattedMessage, `supplier-${supplier.supplierId}`)
          }
        >
          {copyIcon}
        </button>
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
  const selectIdBase = useId();
  const previewSelectId = `${selectIdBase}-supplier`;
  const identityRef = useRef(identityKey);
  const generationRef = useRef(0);
  const downloadControllerRef = useRef(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState(null);
  const [copyPendingKey, setCopyPendingKey] = useState(null);
  const [copyFeedback, setCopyFeedback] = useState(null);
  const [downloadPending, setDownloadPending] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState(null);

  useEffect(() => {
    identityRef.current = identityKey;
  }, [identityKey]);

  useEffect(() => {
    // Bump generation and abort any in-flight download when identity
    // changes or the page unmounts, so late clipboard/export results
    // never show feedback or create a file for the previous session.
    return () => {
      generationRef.current += 1;
      downloadControllerRef.current?.abort();
      downloadControllerRef.current = null;
    };
  }, [identityKey]);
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

  const isCurrentOwner = useCallback(
    (capturedIdentity) =>
      identityRef.current === capturedIdentity &&
      auth.account?.role === 'Owner',
    [auth.account?.role],
  );

  async function copyText(text, key) {
    if (copyPendingKey !== null) return;
    const capturedIdentity = identityKey;
    if (!isCurrentOwner(capturedIdentity)) return;
    const generation = generationRef.current;
    setCopyPendingKey(key);
    setCopyFeedback(null);
    try {
      const clipboard = globalThis.navigator?.clipboard;
      if (!clipboard?.writeText) throw new Error('Clipboard unavailable');
      await clipboard.writeText(text);
      if (
        generationRef.current === generation &&
        isCurrentOwner(capturedIdentity)
      ) {
        setCopyFeedback({ kind: 'success', text: 'Текст скопійовано.' });
      }
    } catch {
      if (
        generationRef.current === generation &&
        isCurrentOwner(capturedIdentity)
      ) {
        setCopyFeedback({
          kind: 'error',
          text: 'Не вдалося скопіювати текст. Спробуйте ще раз.',
        });
      }
    } finally {
      if (generationRef.current === generation) {
        setCopyPendingKey(null);
      }
    }
  }

  async function downloadCsv() {
    if (downloadPending) return;
    const capturedIdentity = identityKey;
    if (!isCurrentOwner(capturedIdentity)) return;
    const generation = generationRef.current;
    const controller = new globalThis.AbortController();
    downloadControllerRef.current = controller;
    setDownloadPending(true);
    setDownloadFeedback(null);
    let objectUrl = null;
    try {
      const bytes = await endpoints.exportPurchaseCsv({
        signal: controller.signal,
      });
      if (
        generationRef.current !== generation ||
        !isCurrentOwner(capturedIdentity) ||
        controller.signal.aborted
      ) {
        return;
      }
      const blob = new globalThis.Blob([bytes], { type: 'text/csv' });
      objectUrl = globalThis.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = csvFilename(data?.generatedAt);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (error) {
      if (
        generationRef.current === generation &&
        isCurrentOwner(capturedIdentity) &&
        error?.name !== 'AbortError' &&
        error?.status !== 401
      ) {
        setDownloadFeedback({
          kind: 'error',
          text: 'Не вдалося завантажити CSV. Спробуйте ще раз.',
        });
      }
    } finally {
      if (objectUrl !== null) {
        globalThis.URL.revokeObjectURL(objectUrl);
      }
      if (downloadControllerRef.current === controller) {
        downloadControllerRef.current = null;
      }
      if (generationRef.current === generation) {
        setDownloadPending(false);
      }
    }
  }

  function handleRetry() {
    setAttempt((value) => value + 1);
  }

  const data = state.data;
  const isEmpty = data !== null && data.suppliers.length === 0;

  const showActions = state.status === 'ready' && data !== null && !isEmpty;
  const selectedSupplier =
    data?.suppliers.find(
      (supplier) => String(supplier.supplierId) === String(selectedSupplierId),
    ) ??
    data?.suppliers[0] ??
    null;
  const copyAllText =
    data?.suppliers
      .map(
        (supplier) => `${supplier.supplierName}\n${supplier.formattedMessage}`,
      )
      .join('\n\n') ?? '';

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
        {showActions && (
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={downloadPending}
              onClick={downloadCsv}
            >
              {downloadIcon}
              <span>CSV</span>
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => globalThis.print()}
            >
              {printIcon}
              <span>Друк</span>
            </button>
          </div>
        )}
      </div>

      {copyFeedback && showActions && (
        <p
          role={copyFeedback.kind === 'success' ? 'status' : 'alert'}
          className={
            copyFeedback.kind === 'success'
              ? styles.successText
              : styles.errorText
          }
        >
          {copyFeedback.text}
        </p>
      )}
      {downloadFeedback && showActions && (
        <p
          role={downloadFeedback.kind === 'success' ? 'status' : 'alert'}
          className={
            downloadFeedback.kind === 'success'
              ? styles.successText
              : styles.errorText
          }
        >
          {downloadFeedback.text}
        </p>
      )}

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
              <SupplierCard
                key={supplier.supplierId}
                supplier={supplier}
                onCopy={copyText}
                copyDisabled={copyPendingKey !== null}
              />
            ))}
          </div>
          <div className={styles.sideColumn}>
            <section
              className={styles.previewCard}
              aria-label="Текст для постачальника"
            >
              <p className={styles.previewTitle}>Текст для постачальника</p>
              <p className={styles.previewHint}>
                Оберіть постачальника ліворуч
              </p>
              <label className={styles.supplierLabel} htmlFor={previewSelectId}>
                Постачальник
              </label>
              <select
                id={previewSelectId}
                className={styles.supplierSelect}
                value={
                  selectedSupplier ? String(selectedSupplier.supplierId) : ''
                }
                onChange={(event) => setSelectedSupplierId(event.target.value)}
              >
                {data.suppliers.map((supplier) => (
                  <option
                    key={supplier.supplierId}
                    value={String(supplier.supplierId)}
                  >
                    {supplier.supplierName}
                  </option>
                ))}
              </select>
              <textarea
                className={styles.previewText}
                aria-label="Попередній перегляд тексту для постачальника"
                readOnly
                rows={8}
                value={selectedSupplier?.formattedMessage ?? ''}
              />
              <button
                type="button"
                className={styles.primaryButton}
                disabled={copyPendingKey !== null || !selectedSupplier}
                onClick={() =>
                  selectedSupplier &&
                  copyText(
                    selectedSupplier.formattedMessage,
                    `preview-${selectedSupplier.supplierId}`,
                  )
                }
              >
                Скопіювати текст
              </button>
            </section>
            <aside
              className={styles.explanationCard}
              aria-label="Як рахується кількість"
            >
              <h2 className={styles.explanationTitle}>
                Як рахується кількість
              </h2>
              <p className={styles.explanationText}>
                витрата × (дні доставки + 7) − залишок, округлено до упаковки.
              </p>
            </aside>
          </div>
        </div>
      )}

      {data && state.status === 'ready' && !isEmpty && (
        <div className={styles.mobileActions}>
          <button
            type="button"
            className={`${styles.primaryButton} ${styles.mobileCopyAllButton}`}
            disabled={copyPendingKey !== null}
            onClick={() => copyText(copyAllText, 'all')}
          >
            Скопіювати все
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={downloadPending}
            onClick={downloadCsv}
          >
            {downloadIcon}
            <span>CSV</span>
          </button>
        </div>
      )}
    </div>
  );
}
