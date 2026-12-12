import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth/useAuth.js';
import { createStockEndpoints } from '../api/stockEndpoints.js';
import { createShiftEndpoints } from '../api/shiftEndpoints.js';
import styles from './ShiftClosePage.module.css';

const unitLabels = { KG: 'кг', L: 'л', PCS: 'шт' };
const countFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
});
const stockFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
});
const closedAtFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const shiftItemFieldPattern =
  /^items\[(0|[1-9]\d*)\]\.(productId|usedQuantity|spoiledQuantity)$/;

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

function formatSubtitle(operator) {
  const now = new Date();
  const weekdayRaw = new Intl.DateTimeFormat('uk-UA', {
    weekday: 'long',
  }).format(now);
  const weekday = weekdayRaw.charAt(0).toUpperCase() + weekdayRaw.slice(1);
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const date = `${day}.${month}`;
  return operator ? `${weekday}, ${date} · ${operator}` : `${weekday}, ${date}`;
}

const quantityPattern = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;

function parseRowField(raw) {
  const trimmed = String(raw ?? '').trim();
  if (trimmed === '') return { present: false, valid: true, value: 0 };
  if (!quantityPattern.test(trimmed)) {
    return { present: true, valid: false, value: Number.NaN };
  }
  const value = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(value) || value < 0) {
    return { present: true, valid: false, value: Number.NaN };
  }
  return { present: true, valid: true, value };
}

function deriveRows(items, draft) {
  return items.map((item) => {
    const productId = String(item.id);
    const entry = draft[productId] ?? { used: '', spoiled: '' };
    const used = parseRowField(entry.used);
    const spoiled = parseRowField(entry.spoiled);
    const filled = used.present || spoiled.present;
    const hasInvalid =
      (used.present && !used.valid) || (spoiled.present && !spoiled.valid);
    const spoiledCounted = spoiled.valid && spoiled.value > 0;
    return {
      productId: item.id,
      name: item.name,
      currentStock: item.currentStock,
      unit: item.unit,
      unitLabel: unitLabels[item.unit] ?? item.unit,
      usedRaw: entry.used,
      spoiledRaw: entry.spoiled,
      used,
      spoiled,
      filled,
      hasInvalid,
      spoiledCounted,
    };
  });
}

function submissionItems(rows) {
  return rows
    .filter((row) => row.filled && !row.hasInvalid)
    .map((row) => ({
      productId: row.productId,
      usedQuantity: row.used.valid ? row.used.value : 0,
      spoiledQuantity: row.spoiled.valid ? row.spoiled.value : 0,
    }));
}

function fieldId(productId, kind) {
  const safe = String(productId).replace(/[^A-Za-z0-9_-]/g, '-');
  return `shift-${safe}-${kind}`;
}

function isValidConfirmation(result, frozenItems) {
  if (!result || typeof result !== 'object') return false;
  const expectedSpoiled = frozenItems.filter(
    (item) => item.spoiledQuantity > 0,
  ).length;
  return (
    typeof result.closedAt === 'string' &&
    result.closedAt.length > 0 &&
    Number.isFinite(Date.parse(result.closedAt)) &&
    typeof result.performedBy === 'string' &&
    result.performedBy.trim().length > 0 &&
    result.processedItemsCount === frozenItems.length &&
    result.spoiledItemsCount === expectedSpoiled
  );
}

function formatClosedAt(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? closedAtFormatter.format(date)
    : value;
}

export default function ShiftClosePage() {
  const auth = useAuth();
  const requestFn = auth.protectedRequest ?? auth.request;
  const endpoints = useMemo(() => createStockEndpoints(requestFn), [requestFn]);
  const shiftEndpoints = useMemo(
    () => createShiftEndpoints(requestFn),
    [requestFn],
  );
  const [listState, setListState] = useState({
    status: 'loading',
    items: [],
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [uncertain, setUncertain] = useState(false);
  const [serverFieldErrors, setServerFieldErrors] = useState({});
  const submittingRef = useRef(false);
  const uncertainRef = useRef(false);
  const generationRef = useRef(0);
  const submitControllerRef = useRef(null);
  const sessionKey = `${auth.account?.username ?? ''}|${auth.role ?? ''}`;
  const previousSessionRef = useRef(sessionKey);

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      submitControllerRef.current?.abort();
    };
  }, [shiftEndpoints, sessionKey]);

  useEffect(() => {
    if (previousSessionRef.current === sessionKey) return;
    previousSessionRef.current = sessionKey;
    generationRef.current += 1;
    submitControllerRef.current?.abort();
    submittingRef.current = false;
    uncertainRef.current = false;
    setSubmitting(false);
    setUncertain(false);
    setDraft({});
    setServerFieldErrors({});
    setConfirmation(null);
    setSaveError(null);
  }, [sessionKey]);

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

  const items = useMemo(
    () => (listState.status === 'ready' ? listState.items : []),
    [listState],
  );
  const denied =
    listState.status === 'error' &&
    listState.error &&
    (listState.error.status === 403 || listState.error.code === 'FORBIDDEN');
  const failed = listState.status === 'error' && !denied;
  const empty = listState.status === 'ready' && items.length === 0;

  const rows = useMemo(() => deriveRows(items, draft), [items, draft]);
  const filledCount = rows.filter((row) => row.filled).length;
  const spoiledCount = rows.filter((row) => row.spoiledCounted).length;
  const hasInvalid = rows.some((row) => row.hasInvalid);
  const ready = listState.status === 'ready' && !empty;
  const canSubmit =
    ready && filledCount > 0 && !hasInvalid && !submitting && !uncertain;
  const formDisabled = !ready;
  const inputsDisabled = formDisabled || submitting;
  const operator = auth.account?.username;
  const subtitle = formatSubtitle(operator);

  function handleRetry() {
    setListState({ status: 'loading', items: [], error: null });
    setAttempt((value) => value + 1);
  }

  function handleFieldChange(productId, kind, value) {
    const key = String(productId);
    setDraft((previous) => ({
      ...previous,
      [key]: {
        used: previous[key]?.used ?? '',
        spoiled: previous[key]?.spoiled ?? '',
        [kind]: value,
      },
    }));
    setServerFieldErrors((previous) => {
      const errorKey = `${key}:${kind}`;
      if (!Object.hasOwn(previous, errorKey)) return previous;
      const next = { ...previous };
      delete next[errorKey];
      return next;
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submittingRef.current || uncertainRef.current || !canSubmit) return;
    const frozenItems = submissionItems(rows).map((item) => ({ ...item }));
    if (frozenItems.length === 0) return;
    const frozenById = new Map(
      rows.map((row) => [
        String(row.productId),
        { currentStock: row.currentStock, unitLabel: row.unitLabel },
      ]),
    );
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    const controller = new globalThis.AbortController();
    submitControllerRef.current = controller;
    submittingRef.current = true;
    setSubmitting(true);
    setSaveError(null);
    setConfirmation(null);
    setServerFieldErrors({});
    try {
      const result = await shiftEndpoints.closeShift(
        { items: frozenItems },
        { signal: controller.signal },
      );
      if (generationRef.current !== generation) return;
      if (!isValidConfirmation(result, frozenItems)) {
        uncertainRef.current = true;
        setUncertain(true);
        setSaveError({ kind: 'uncertain' });
        return;
      }
      setConfirmation(result);
      setDraft({});
      setServerFieldErrors({});
      setAttempt((value) => value + 1);
    } catch (error) {
      if (generationRef.current !== generation) return;
      if (error?.name === 'AbortError') return;
      if (error?.status === 401) return;
      if (error?.status === 422) {
        const mapped = {};
        let formMessage = null;
        let hasMapped = false;
        const source = error.fieldErrors;
        if (source && typeof source === 'object' && !Array.isArray(source)) {
          for (const [field, messages] of Object.entries(source)) {
            const text = Array.isArray(messages)
              ? messages.join(' ')
              : String(messages);
            if (field === 'items') {
              formMessage = formMessage ? `${formMessage} ${text}` : text;
              hasMapped = true;
              continue;
            }
            const match = shiftItemFieldPattern.exec(field);
            if (!match) continue;
            const item = frozenItems[Number(match[1])];
            if (!item) continue;
            const kind = match[2] === 'spoiledQuantity' ? 'spoiled' : 'used';
            const productKey = String(item.productId);
            const info = frozenById.get(productKey);
            let combined = '';
            if (
              match[2] === 'usedQuantity' &&
              info &&
              item.usedQuantity + item.spoiledQuantity > info.currentStock
            ) {
              combined = ` Використано разом із зіпсованим не може перевищувати наявний запас: ${stockFormatter.format(info.currentStock)} ${info.unitLabel}.`;
            }
            const errorKey = `${productKey}:${kind}`;
            mapped[errorKey] = mapped[errorKey]
              ? `${mapped[errorKey]} ${text}${combined}`
              : `${text}${combined}`;
            hasMapped = true;
          }
        }
        if (hasMapped) {
          setServerFieldErrors(mapped);
          setSaveError(
            formMessage ? { kind: 'rejected', message: formMessage } : null,
          );
        } else {
          setSaveError({ kind: 'rejected' });
        }
        return;
      }
      if (error?.status === 400 || error?.status === 404) {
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
      uncertainRef.current = true;
      setUncertain(true);
      setSaveError({ kind: 'uncertain' });
    } finally {
      if (generationRef.current === generation) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  }

  return (
    <div className={styles.page}>
      <h1>Закриття зміни</h1>
      <p className={styles.subtitle}>{subtitle}</p>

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
          Немає доступних продуктів для закриття зміни.
        </p>
      )}

      {confirmation && (
        <div role="status" className={styles.confirmationBlock}>
          <p>
            Підтверджено: закрито {formatClosedAt(confirmation.closedAt)} ·{' '}
            {confirmation.performedBy} · оброблено{' '}
            {pluralCount(confirmation.processedItemsCount, [
              'позицію',
              'позиції',
              'позицій',
            ])}{' '}
            · зіпсовано{' '}
            {pluralCount(confirmation.spoiledItemsCount, [
              'позицію',
              'позиції',
              'позицій',
            ])}
            .
          </p>
        </div>
      )}

      {saveError?.kind === 'denied' && (
        <div className={styles.statusBlock}>
          <p role="alert" className={styles.errorText}>
            Доступ заборонено. У вас немає прав для збереження зміни.
          </p>
        </div>
      )}

      {saveError?.kind === 'preparation' && (
        <div className={styles.statusBlock}>
          <p role="alert" className={styles.errorText}>
            Не вдалося підготувати збереження: дані не надіслано. Спробуйте ще
            раз.
          </p>
        </div>
      )}

      {saveError?.kind === 'rejected' && (
        <div className={styles.statusBlock}>
          <p role="alert" className={styles.errorText}>
            {saveError.message ??
              'Не вдалося зберегти зміну. Перевірте введені дані та спробуйте ще раз.'}
          </p>
        </div>
      )}

      {saveError?.kind === 'uncertain' && (
        <div className={styles.uncertainBlock}>
          <p role="alert">
            Збереження не підтверджено. Можливо, зміну вже збережено. Повторне
            надсилання заблоковано. Перевірте розділ{' '}
            <Link to="/stock" className={styles.stockLink}>
              «Склад»
            </Link>{' '}
            та історію рухів товару.
          </p>
        </div>
      )}

      <form noValidate onSubmit={handleSubmit} className={styles.form}>
        {ready && (
          <>
            <div className={styles.columnHeadings} aria-hidden="true">
              <span>Продукт</span>
              <span>Використано</span>
              <span>Зіпсовано</span>
            </div>
            <ul className={styles.rows}>
              {rows.map((row) => {
                const usedId = fieldId(row.productId, 'used');
                const spoiledId = fieldId(row.productId, 'spoiled');
                const usedErrorId = `${usedId}-error`;
                const spoiledErrorId = `${spoiledId}-error`;
                const usedInvalid = row.used.present && !row.used.valid;
                const spoiledInvalid =
                  row.spoiled.present && !row.spoiled.valid;
                const usedServerError =
                  serverFieldErrors[`${row.productId}:used`];
                const spoiledServerError =
                  serverFieldErrors[`${row.productId}:spoiled`];
                const usedErrorText = usedInvalid
                  ? 'Введіть число не менше нуля.'
                  : usedServerError;
                const spoiledErrorText = spoiledInvalid
                  ? 'Введіть число не менше нуля.'
                  : spoiledServerError;
                const usedAriaInvalid = usedInvalid || Boolean(usedServerError);
                const spoiledAriaInvalid =
                  spoiledInvalid || Boolean(spoiledServerError);
                return (
                  <li key={String(row.productId)} className={styles.row}>
                    <div className={styles.productInfo}>
                      <p className={styles.productName}>{row.name}</p>
                      <p className={styles.productMeta}>
                        {row.unitLabel} · є{' '}
                        {stockFormatter.format(row.currentStock)}
                      </p>
                    </div>
                    <div className={styles.field}>
                      <label htmlFor={usedId} className={styles.visuallyHidden}>
                        {row.name} — використано
                      </label>
                      <input
                        id={usedId}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="0"
                        className={styles.input}
                        value={row.usedRaw}
                        onChange={(event) =>
                          handleFieldChange(
                            row.productId,
                            'used',
                            event.target.value,
                          )
                        }
                        disabled={inputsDisabled}
                        aria-invalid={usedAriaInvalid ? true : undefined}
                        aria-describedby={
                          usedAriaInvalid ? usedErrorId : undefined
                        }
                      />
                      {usedErrorText && (
                        <p
                          id={usedErrorId}
                          role="alert"
                          className={styles.errorText}
                        >
                          {usedErrorText}
                        </p>
                      )}
                    </div>
                    <div className={styles.field}>
                      <label
                        htmlFor={spoiledId}
                        className={styles.visuallyHidden}
                      >
                        {row.name} — зіпсовано
                      </label>
                      <input
                        id={spoiledId}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="0"
                        className={`${styles.input} ${row.spoiledCounted ? styles.inputSpoiled : ''}`}
                        value={row.spoiledRaw}
                        onChange={(event) =>
                          handleFieldChange(
                            row.productId,
                            'spoiled',
                            event.target.value,
                          )
                        }
                        disabled={inputsDisabled}
                        aria-invalid={spoiledAriaInvalid ? true : undefined}
                        aria-describedby={
                          spoiledAriaInvalid ? spoiledErrorId : undefined
                        }
                      />
                      {spoiledErrorText && (
                        <p
                          id={spoiledErrorId}
                          role="alert"
                          className={styles.errorText}
                        >
                          {spoiledErrorText}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className={styles.summary}>
              Заповнено {filledCount} з {rows.length} · зіпсовано{' '}
              {pluralCount(spoiledCount, ['позицію', 'позиції', 'позицій'])}
            </p>
          </>
        )}

        {submitting && (
          <p role="status" className={styles.progressMessage}>
            Збереження…
          </p>
        )}

        <button
          type="submit"
          className={styles.submitButton}
          disabled={!canSubmit}
        >
          <span aria-hidden="true">✓</span> Зберегти зміну
        </button>
      </form>
    </div>
  );
}
