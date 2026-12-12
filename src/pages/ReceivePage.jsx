import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth/useAuth.js';
import { createStockEndpoints } from '../api/stockEndpoints.js';
import { createReceiptEndpoints } from '../api/receiptEndpoints.js';
import styles from './ReceivePage.module.css';

const unitLabels = { KG: 'кг', L: 'л', PCS: 'шт' };
const minimumQuantity = 0.001;
const countFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
});
const stockFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
});
const receiptFieldKeys = {
  productId: 'product',
  quantity: 'quantity',
  receivedDate: 'receivedDate',
  expiryDate: 'expiryDate',
};

function pluralCount(value, [one, few, many]) {
  const formatted = countFormatter.format(value);
  if (!Number.isInteger(value)) return `${formatted} ${few}`;
  if (value === 1) return `${formatted} ${one}`;
  const last = value % 10;
  const lastTwo = value % 100;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return `${formatted} ${few}`;
  }
  return `${formatted} ${many}`;
}

function parseCalendarDate(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function formatCalendarDate(year, month, day) {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysToDate(value, days) {
  const parsed = parseCalendarDate(value);
  if (!parsed) return '';
  const date = new Date(
    Date.UTC(parsed.year, parsed.month - 1, parsed.day + days),
  );
  return formatCalendarDate(
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
  );
}

function parseQuantity(raw) {
  const normalized = String(raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(',', '.');
  if (normalized === '') return Number.NaN;
  return Number(normalized);
}

function isValidShelfLifeDays(days) {
  return (
    typeof days === 'number' &&
    Number.isFinite(days) &&
    Number.isInteger(days) &&
    days >= 0
  );
}

function validateDraft({
  selectedProduct,
  quantity,
  receivedDate,
  expiryDate,
}) {
  const errors = {};
  if (!selectedProduct) {
    errors.product = 'Оберіть продукт.';
  }
  const parsedQuantity = parseQuantity(quantity);
  if (!Number.isFinite(parsedQuantity) || parsedQuantity < minimumQuantity) {
    errors.quantity = 'Введіть кількість не менше 0,001.';
  }
  const parsedReceived = parseCalendarDate(receivedDate);
  if (!receivedDate) {
    errors.receivedDate = 'Введіть дату надходження.';
  } else if (!parsedReceived) {
    errors.receivedDate = 'Введіть дійсну дату надходження.';
  }
  if (expiryDate) {
    const parsedExpiry = parseCalendarDate(expiryDate);
    if (!parsedExpiry) {
      errors.expiryDate = 'Введіть дійсну дату придатності.';
    } else if (parsedReceived && expiryDate < receivedDate) {
      errors.expiryDate =
        'Дата придатності не може бути раніше дати надходження.';
    }
  }
  return errors;
}

export default function ReceivePage() {
  const auth = useAuth();
  const requestFn = auth.protectedRequest ?? auth.request;
  const endpoints = useMemo(() => createStockEndpoints(requestFn), [requestFn]);
  const receiptEndpoints = useMemo(
    () => createReceiptEndpoints(requestFn),
    [requestFn],
  );
  const [listState, setListState] = useState({
    status: 'loading',
    items: [],
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState({
    productId: '',
    quantity: '',
    receivedDate: '',
    expiryDate: '',
    expiryManual: false,
    errors: {},
  });
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const submittingRef = useRef(false);
  const generationRef = useRef(0);
  const submitControllerRef = useRef(null);

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      submitControllerRef.current?.abort();
    };
  }, [receiptEndpoints]);

  useEffect(() => {
    const controller = new globalThis.AbortController();
    let active = true;
    endpoints
      .listProducts({ signal: controller.signal })
      .then((data) => {
        if (!active) return;
        setListState({
          status: 'ready',
          items: Array.isArray(data?.items) ? data.items : [],
          error: null,
        });
      })
      .catch((error) => {
        if (!active) return;
        if (error?.name === 'AbortError') return;
        if (error?.status === 401) return;
        setListState({ status: 'error', items: [], error });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, endpoints]);

  const items = listState.status === 'ready' ? listState.items : [];
  const denied =
    listState.status === 'error' &&
    listState.error &&
    (listState.error.status === 403 || listState.error.code === 'FORBIDDEN');
  const failed = listState.status === 'error' && !denied;
  const empty = listState.status === 'ready' && items.length === 0;
  const formDisabled = listState.status !== 'ready' || empty;
  const inputsDisabled = formDisabled || submitting;

  const selectedProduct = items.find(
    (item) => String(item.id) === draft.productId,
  );

  const suggestedExpiry = useMemo(() => {
    if (!selectedProduct) return '';
    if (!isValidShelfLifeDays(selectedProduct.defaultShelfLifeDays)) return '';
    return addDaysToDate(
      draft.receivedDate,
      selectedProduct.defaultShelfLifeDays,
    );
  }, [draft.receivedDate, selectedProduct]);

  const displayedExpiry = draft.expiryManual
    ? draft.expiryDate
    : suggestedExpiry;
  const showHelper = !draft.expiryManual && suggestedExpiry !== '';

  const productRef = useRef(null);
  const quantityRef = useRef(null);
  const receivedDateRef = useRef(null);
  const expiryDateRef = useRef(null);

  function clearError(key) {
    setDraft((previous) => {
      if (!previous.errors[key]) return previous;
      const errors = { ...previous.errors };
      delete errors[key];
      return { ...previous, errors };
    });
  }

  function handleRetry() {
    setListState({ status: 'loading', items: [], error: null });
    setAttempt((value) => value + 1);
  }

  function handleProductChange(event) {
    const value = event.target.value;
    setDraft((previous) => ({
      ...previous,
      productId: value,
      expiryDate: '',
      expiryManual: false,
      errors: { ...previous.errors, product: undefined },
    }));
    clearError('product');
  }

  function handleQuantityChange(event) {
    const value = event.target.value;
    setDraft((previous) => ({ ...previous, quantity: value }));
    clearError('quantity');
  }

  function handleReceivedDateChange(event) {
    const value = event.target.value;
    setDraft((previous) => ({ ...previous, receivedDate: value }));
    clearError('receivedDate');
  }

  function handleExpiryDateChange(event) {
    const value = event.target.value;
    setDraft((previous) => ({
      ...previous,
      expiryDate: value,
      expiryManual: true,
    }));
    clearError('expiryDate');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submittingRef.current) return;
    const errors = validateDraft({
      selectedProduct,
      quantity: draft.quantity,
      receivedDate: draft.receivedDate,
      expiryDate: displayedExpiry,
    });
    setDraft((previous) => ({ ...previous, errors }));
    if (errors.product) {
      productRef.current?.focus();
      return;
    }
    if (errors.quantity) {
      quantityRef.current?.focus();
      return;
    }
    if (errors.receivedDate) {
      receivedDateRef.current?.focus();
      return;
    }
    if (errors.expiryDate) {
      expiryDateRef.current?.focus();
      return;
    }
    const payload = {
      productId: Number(selectedProduct.id),
      quantity: parseQuantity(draft.quantity),
      receivedDate: draft.receivedDate,
      expiryDate: displayedExpiry || undefined,
    };
    const snapshot = {
      productName: selectedProduct.name,
      unitLabel: unitLabels[selectedProduct.unit] ?? selectedProduct.unit,
    };
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    const controller = new globalThis.AbortController();
    submitControllerRef.current = controller;
    submittingRef.current = true;
    setSubmitting(true);
    setSaveError(null);
    setConfirmation(null);
    try {
      const result = await receiptEndpoints.createReceipt(payload, {
        signal: controller.signal,
      });
      if (generationRef.current !== generation) return;
      if (
        !result ||
        result.productId !== payload.productId ||
        !Number.isFinite(result.newStock) ||
        result.newStock < 0
      ) {
        setSaveError({ kind: 'uncertain' });
        return;
      }
      setConfirmation({
        productName: snapshot.productName,
        unitLabel: snapshot.unitLabel,
        newStock: result.newStock,
      });
      setAttempt((value) => value + 1);
    } catch (error) {
      if (generationRef.current !== generation) return;
      if (error?.name === 'AbortError') return;
      if (error?.status === 401) return;
      if (error?.status === 404) {
        setSaveError(null);
        setDraft((previous) => ({
          ...previous,
          errors: {
            ...previous.errors,
            product: 'Обраний продукт недоступний. Оберіть інший продукт.',
          },
        }));
        setAttempt((value) => value + 1);
        productRef.current?.focus();
        return;
      }
      if (Array.isArray(error?.fieldErrors) || error?.status === 422) {
        const mapped = {};
        const source = error.fieldErrors;
        if (source && typeof source === 'object' && !Array.isArray(source)) {
          for (const [field, message] of Object.entries(source)) {
            const key = receiptFieldKeys[field];
            if (!key) continue;
            mapped[key] = Array.isArray(message)
              ? message.join(' ')
              : String(message);
          }
        }
        if (Object.keys(mapped).length > 0) {
          setSaveError(null);
          setDraft((previous) => ({
            ...previous,
            errors: { ...previous.errors, ...mapped },
          }));
          if (mapped.product) {
            productRef.current?.focus();
          } else if (mapped.quantity) {
            quantityRef.current?.focus();
          } else if (mapped.receivedDate) {
            receivedDateRef.current?.focus();
          } else if (mapped.expiryDate) {
            expiryDateRef.current?.focus();
          }
          return;
        }
        setSaveError({ kind: 'rejected' });
        return;
      }
      if (error?.status === 400) {
        setSaveError({ kind: 'rejected' });
        return;
      }
      if (error?.status === 403 && error?.code === 'FORBIDDEN') {
        setSaveError({ kind: 'denied' });
        return;
      }
      if (error?.code === 'CSRF_REJECTED' || error?.status === 403) {
        setSaveError({
          kind: 'rejected',
          message:
            typeof error?.message === 'string' && error.message
              ? error.message
              : 'Не вдалося підтвердити запит. Спробуйте ще раз.',
        });
        return;
      }
      if (error?.beforeDispatch) {
        setSaveError({ kind: 'preparation' });
        return;
      }
      setSaveError({ kind: 'uncertain' });
    } finally {
      if (generationRef.current === generation) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  }

  const expiryHelperId = 'receive-expiry-date-helper';
  const expiryErrorId = 'receive-expiry-date-error';
  const expiryDescribedBy =
    [
      showHelper ? expiryHelperId : null,
      draft.errors.expiryDate ? expiryErrorId : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div className={styles.page}>
      <Link to="/stock" className={styles.backLink}>
        <span aria-hidden="true">‹</span>
        Назад
      </Link>
      <h1>Надходження</h1>
      <p className={styles.subtitle}>Прийом товару від постачальника</p>

      {listState.status === 'loading' && (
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

      {empty && (
        <p className={styles.emptyMessage}>
          Немає доступних продуктів для надходження.
        </p>
      )}

      {confirmation && (
        <div role="status" className={styles.confirmationBlock}>
          <p>
            Підтверджено: {confirmation.productName} —{' '}
            {stockFormatter.format(confirmation.newStock)}{' '}
            {confirmation.unitLabel}.
          </p>
        </div>
      )}

      {saveError?.kind === 'denied' && (
        <div className={styles.statusBlock}>
          <p role="alert" className={styles.errorText}>
            Доступ заборонено. У вас немає прав для збереження надходження.
          </p>
        </div>
      )}

      {saveError?.kind === 'preparation' && (
        <div className={styles.statusBlock}>
          <p role="alert" className={styles.errorText}>
            Не вдалося підготувати збереження. Спробуйте ще раз.
          </p>
        </div>
      )}

      {saveError?.kind === 'rejected' && (
        <div className={styles.statusBlock}>
          <p role="alert" className={styles.errorText}>
            {saveError.message ??
              'Не вдалося зберегти надходження. Перевірте введені дані та спробуйте ще раз.'}
          </p>
        </div>
      )}

      {saveError?.kind === 'uncertain' && (
        <div className={styles.uncertainBlock}>
          <p role="alert">
            Збереження не підтверджено. Можливо, товар уже надійшов. Перед
            повторним надсиланням перевірте розділ{' '}
            <Link to="/stock" className={styles.stockLink}>
              «Склад»
            </Link>
            .
          </p>
        </div>
      )}

      <form noValidate onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="receive-product">Продукт</label>
          <select
            id="receive-product"
            ref={productRef}
            className={styles.input}
            value={draft.productId}
            onChange={handleProductChange}
            disabled={inputsDisabled}
            aria-invalid={draft.errors.product ? true : undefined}
            aria-describedby={
              draft.errors.product ? 'receive-product-error' : undefined
            }
          >
            <option value="">Оберіть продукт</option>
            {items.map((item) => (
              <option key={String(item.id)} value={String(item.id)}>
                {item.name}
              </option>
            ))}
          </select>
          {draft.errors.product && (
            <p
              id="receive-product-error"
              role="alert"
              className={styles.errorText}
            >
              {draft.errors.product}
            </p>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="receive-quantity">Кількість</label>
          <div className={styles.quantityWrap}>
            <input
              id="receive-quantity"
              ref={quantityRef}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className={`${styles.input} ${styles.quantityInput}`}
              value={draft.quantity}
              onChange={handleQuantityChange}
              disabled={inputsDisabled}
              aria-invalid={draft.errors.quantity ? true : undefined}
              aria-describedby={
                draft.errors.quantity ? 'receive-quantity-error' : undefined
              }
            />
            {selectedProduct && (
              <span className={styles.unitPill}>
                {unitLabels[selectedProduct.unit] ?? selectedProduct.unit}
              </span>
            )}
          </div>
          {draft.errors.quantity && (
            <p
              id="receive-quantity-error"
              role="alert"
              className={styles.errorText}
            >
              {draft.errors.quantity}
            </p>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="receive-received-date">Дата надходження</label>
          <input
            id="receive-received-date"
            ref={receivedDateRef}
            type="date"
            className={styles.input}
            value={draft.receivedDate}
            onChange={handleReceivedDateChange}
            disabled={inputsDisabled}
            aria-invalid={draft.errors.receivedDate ? true : undefined}
            aria-describedby={
              draft.errors.receivedDate
                ? 'receive-received-date-error'
                : undefined
            }
          />
          {draft.errors.receivedDate && (
            <p
              id="receive-received-date-error"
              role="alert"
              className={styles.errorText}
            >
              {draft.errors.receivedDate}
            </p>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="receive-expiry-date">Придатне до</label>
          <input
            id="receive-expiry-date"
            ref={expiryDateRef}
            type="date"
            className={styles.input}
            value={displayedExpiry}
            onChange={handleExpiryDateChange}
            disabled={inputsDisabled}
            aria-invalid={draft.errors.expiryDate ? true : undefined}
            aria-describedby={expiryDescribedBy}
          />
          {showHelper && (
            <p id={expiryHelperId} className={styles.helperText}>
              {`Підставлено автоматично: +${pluralCount(selectedProduct.defaultShelfLifeDays, ['день', 'дні', 'днів'])}. Можна змінити.`}
            </p>
          )}
          {draft.errors.expiryDate && (
            <p id={expiryErrorId} role="alert" className={styles.errorText}>
              {draft.errors.expiryDate}
            </p>
          )}
        </div>

        {submitting && (
          <p role="status" className={styles.progressMessage}>
            Збереження…
          </p>
        )}

        <button
          type="submit"
          className={styles.submitButton}
          disabled={inputsDisabled}
        >
          Зберегти надходження
        </button>
      </form>
    </div>
  );
}
