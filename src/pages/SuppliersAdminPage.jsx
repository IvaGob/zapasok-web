import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth/useAuth.js';
import { createProductAdminEndpoints } from '../api/productAdminEndpoints.js';
import { createSupplierAdminEndpoints } from '../api/supplierAdminEndpoints.js';
import SupplierForm from './SupplierForm.jsx';
import styles from './SuppliersAdminPage.module.css';

const countFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
});

function formatCount(value) {
  return countFormatter.format(value);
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

function SupplierRow({ supplier, onEdit, onArchive, disabled }) {
  const note = supplier.deliveryNote ?? '';
  const mobileDetail = [
    supplier.phone,
    formatDeliveryDays(supplier.deliveryDays),
    note,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <tr className={styles.tableRow}>
      <td className={styles.supplierCell}>
        <span className={styles.supplierName}>{supplier.name}</span>
        <span className={styles.mobileDetail}>{mobileDetail}</span>
      </td>
      <td className={`${styles.desktopOnly} ${styles.mutedCell}`}>
        {supplier.phone}
      </td>
      <td className={`${styles.desktopOnly} ${styles.mutedCell}`}>
        {formatDeliveryDays(supplier.deliveryDays)}
      </td>
      <td className={`${styles.desktopOnly} ${styles.mutedCell}`}>{note}</td>
      <td className={styles.actionsCell}>
        <button
          type="button"
          className={styles.editButton}
          aria-label={`Редагувати ${supplier.name}`}
          disabled={disabled}
          onClick={() => onEdit(supplier)}
        >
          Редагувати
        </button>
        <button
          type="button"
          className={styles.archiveButton}
          aria-label={`Архівувати ${supplier.name}`}
          disabled={disabled}
          onClick={(event) => onArchive(supplier, event.currentTarget)}
        >
          Архівувати
        </button>
      </td>
    </tr>
  );
}

export default function SuppliersAdminPage() {
  const auth = useAuth();
  const requestFn = auth.protectedRequest ?? auth.request;
  const endpoints = useMemo(
    () => createProductAdminEndpoints(requestFn),
    [requestFn],
  );
  const supplierEndpoints = useMemo(
    () => createSupplierAdminEndpoints(requestFn),
    [requestFn],
  );
  const [state, setState] = useState({
    status: 'loading',
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [created, setCreated] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [archived, setArchived] = useState(false);
  const [archivingSupplier, setArchivingSupplier] = useState(null);
  const [archiveMessage, setArchiveMessage] = useState('');
  const [archiveUncertain, setArchiveUncertain] = useState(false);
  const [archivePending, setArchivePending] = useState(false);
  const suppliersHeadingRef = useRef(null);
  const addSupplierRef = useRef(null);
  const returnFocus = useRef(null);
  const archiveLocked = useRef(false);
  const archiveCancelRef = useRef(null);
  const archiveTriggerRef = useRef(null);
  const archiveRestoreFocus = useRef(false);

  useEffect(() => {
    const controller = new globalThis.AbortController();
    let active = true;
    endpoints
      .listSuppliers({ signal: controller.signal })
      .then((items) => {
        if (!active) return;
        const data = [...items].sort((a, b) => a.id - b.id);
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
  }, [attempt, endpoints]);

  useLayoutEffect(() => {
    if (creating || editingSupplier || !returnFocus.current) return;
    const target =
      returnFocus.current === 'add' ? addSupplierRef.current : null;
    returnFocus.current = null;
    (target ?? suppliersHeadingRef.current)?.focus();
  }, [creating, editingSupplier]);

  useEffect(() => {
    if (archivingSupplier) {
      archiveCancelRef.current?.focus();
      return;
    }
    if (archiveRestoreFocus.current) {
      archiveRestoreFocus.current = false;
      archiveTriggerRef.current?.focus();
    }
  }, [archivingSupplier]);

  const denied =
    state.status === 'error' &&
    state.error &&
    (state.error.status === 403 || state.error.code === 'FORBIDDEN');

  function handleRetry() {
    setState({ status: 'loading', data: null, error: null });
    setAttempt((value) => value + 1);
  }

  function refreshSuppliers() {
    returnFocus.current = 'catalog';
    setCreating(false);
    setEditingSupplier(null);
    handleRetry();
  }

  function handleCancel() {
    returnFocus.current = 'add';
    setCreating(false);
    setEditingSupplier(null);
  }

  function handleCreated() {
    setCreated(true);
    refreshSuppliers();
  }

  function handleUpdated() {
    setUpdated(true);
    refreshSuppliers();
  }

  function handleEdit(supplier) {
    setUpdated(false);
    setEditingSupplier(supplier);
  }

  function handleArchive(supplier, trigger) {
    setUpdated(false);
    setArchived(false);
    archiveTriggerRef.current = trigger ?? null;
    setArchiveMessage('');
    setArchiveUncertain(false);
    setArchivePending(false);
    setArchivingSupplier(supplier);
  }

  function handleArchiveCancel() {
    if (archiveLocked.current || archiveUncertain) return;
    archiveRestoreFocus.current = true;
    setArchivingSupplier(null);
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
    setArchivingSupplier(null);
    setArchiveMessage('');
    setArchiveUncertain(false);
    refreshSuppliers();
    suppliersHeadingRef.current?.focus();
  }

  async function handleArchiveConfirm() {
    if (archiveLocked.current || archiveUncertain || !archivingSupplier) return;
    const supplier = archivingSupplier;
    archiveLocked.current = true;
    setArchivePending(true);
    setArchiveMessage('');
    let confirmed = false;
    try {
      await supplierEndpoints.archiveSupplier(supplier.id);
      confirmed = true;
    } catch (error) {
      if (error?.beforeDispatch) {
        setArchiveMessage('Не вдалося підготувати запит. Спробуйте ще раз.');
      } else if (error?.status === 403 || error?.code === 'CSRF_REJECTED') {
        setArchiveMessage(
          'Доступ заборонено або не вдалося підтвердити запит.',
        );
      } else if (error?.status === 409) {
        setArchiveMessage(
          'Активні продукти досі використовують цього постачальника, тому його не можна архівувати. Дані постачальника та продуктів не змінено.',
        );
      } else if (error?.status === 404) {
        setArchiveMessage(
          'Постачальника вже архівовано або не знайдено. Перевірте каталог.',
        );
      } else if (error?.status === 400 || error?.status === 415) {
        setArchiveMessage(
          'Сервіс відхилив запит. Перевірте дані постачальника.',
        );
      } else if (error?.status !== 401) {
        setArchiveUncertain(true);
        setArchiveMessage(
          'Постачальник міг бути архівований. Перевірте каталог перед новою спробою.',
        );
      }
    } finally {
      archiveLocked.current = false;
      setArchivePending(false);
    }
    if (confirmed) {
      setArchived(true);
      setArchivingSupplier(null);
      setArchiveMessage('');
      setArchiveUncertain(false);
      refreshSuppliers();
      suppliersHeadingRef.current?.focus();
    }
  }

  const data = state.data;
  const isEmpty = data !== null && data.length === 0;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.headerText}>
          <h1 ref={suppliersHeadingRef} tabIndex={-1}>
            Постачальники
          </h1>
          {data && (
            <p className={styles.subtitle}>
              {pluralCount(data.length, [
                'постачальник',
                'постачальники',
                'постачальників',
              ])}
            </p>
          )}
        </div>
        {!creating && !editingSupplier && state.status === 'ready' && (
          <button
            ref={addSupplierRef}
            type="button"
            className={styles.primaryButton}
            onClick={() => {
              setCreated(false);
              setUpdated(false);
              setArchived(false);
              setCreating(true);
            }}
          >
            Додати постачальника
          </button>
        )}
      </div>

      {created && <p role="status">Постачальника створено.</p>}
      {updated && <p role="status">Постачальника оновлено.</p>}
      {archived && <p role="status">Постачальника архівовано.</p>}
      {creating && (
        <SupplierForm
          endpoints={supplierEndpoints}
          onCancel={handleCancel}
          onCreated={handleCreated}
          onCheckCatalog={refreshSuppliers}
        />
      )}
      {editingSupplier && (
        <SupplierForm
          key={editingSupplier.id}
          supplier={editingSupplier}
          endpoints={supplierEndpoints}
          onCancel={handleCancel}
          onUpdated={handleUpdated}
          onCheckCatalog={refreshSuppliers}
        />
      )}

      {archivingSupplier && (
        <div className={styles.dialogBackdrop}>
          <div
            className={styles.dialogCard}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="archive-supplier-title"
            aria-describedby="archive-supplier-description"
            onKeyDown={handleArchiveDialogKeyDown}
          >
            <h2 id="archive-supplier-title">Архівувати постачальника?</h2>
            <p id="archive-supplier-description">
              {`Постачальника «${archivingSupplier.name}» буде архівовано.`}
            </p>
            <p>
              Постачальник більше не буде доступний для активного використання,
              але пов&apos;язані записи та історія руху збережуться без змін.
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
            <p className={styles.emptyMessage}>Немає постачальників</p>
          ) : (
            <div className={styles.tableCard}>
              <div className={styles.tableScroll}>
                <table className={styles.table} aria-label="Постачальники">
                  <thead className={styles.tableHead}>
                    <tr>
                      <th scope="col">Постачальник</th>
                      <th scope="col" className={styles.desktopOnly}>
                        Телефон
                      </th>
                      <th scope="col" className={styles.desktopOnly}>
                        Доставка
                      </th>
                      <th scope="col" className={styles.desktopOnly}>
                        Примітка
                      </th>
                      <th scope="col">Дії</th>
                    </tr>
                  </thead>
                  <tbody className={styles.tableBody}>
                    {data.map((supplier) => (
                      <SupplierRow
                        key={supplier.id}
                        supplier={supplier}
                        onEdit={handleEdit}
                        onArchive={handleArchive}
                        disabled={Boolean(
                          creating || editingSupplier || archivingSupplier,
                        )}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
