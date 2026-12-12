import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/useAuth.js';
import { createStockEndpoints } from '../api/stockEndpoints.js';
import styles from './ShiftClosePage.module.css';

const unitLabels = { KG: 'кг', L: 'л', PCS: 'шт' };
const countFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
});
const stockFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
});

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

export default function ShiftClosePage() {
  const auth = useAuth();
  const requestFn = auth.protectedRequest ?? auth.request;
  const endpoints = useMemo(() => createStockEndpoints(requestFn), [requestFn]);
  const [listState, setListState] = useState({
    status: 'loading',
    items: [],
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState({});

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
  const canSubmit = ready && filledCount > 0 && !hasInvalid;
  const formDisabled = !ready;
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
  }

  function handleSubmit(event) {
    event.preventDefault();
    void submissionItems(rows);
    if (!canSubmit) return;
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
                        disabled={formDisabled}
                        aria-invalid={usedInvalid ? true : undefined}
                        aria-describedby={usedInvalid ? usedErrorId : undefined}
                      />
                      {usedInvalid && (
                        <p
                          id={usedErrorId}
                          role="alert"
                          className={styles.errorText}
                        >
                          Введіть число не менше нуля.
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
                        disabled={formDisabled}
                        aria-invalid={spoiledInvalid ? true : undefined}
                        aria-describedby={
                          spoiledInvalid ? spoiledErrorId : undefined
                        }
                      />
                      {spoiledInvalid && (
                        <p
                          id={spoiledErrorId}
                          role="alert"
                          className={styles.errorText}
                        >
                          Введіть число не менше нуля.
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
