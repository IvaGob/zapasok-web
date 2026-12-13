import { useEffect, useRef, useState } from 'react';
import { validateSupplierDraft } from '../api/supplierAdminEndpoints.js';
import styles from './SuppliersAdminPage.module.css';

const fields = [
  { name: 'name', label: 'Назва постачальника' },
  { name: 'phone', label: 'Телефон' },
  { name: 'deliveryDays', label: 'Термін доставки (днів)', min: 1, step: 1 },
  {
    name: 'deliveryNote',
    label: 'Примітка (необов’язково)',
    optional: true,
  },
];

function readDraft(form) {
  const values = new globalThis.FormData(form);
  const deliveryDays = values.get('deliveryDays');
  const deliveryNote = values.get('deliveryNote');
  const draft = {
    name: values.get('name'),
    phone: values.get('phone'),
    deliveryDays: deliveryDays ? Number(deliveryDays) : NaN,
  };
  if (deliveryNote !== '') draft.deliveryNote = deliveryNote;
  return draft;
}

export default function SupplierForm({
  endpoints,
  onCancel,
  onCreated,
  onCheckCatalog,
}) {
  const [fieldErrors, setFieldErrors] = useState({});
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const locked = useRef(false);
  const heading = useRef(null);

  useEffect(() => {
    heading.current.focus();
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (locked.current || uncertain) return;
    const draft = readDraft(event.currentTarget);
    const errors = validateSupplierDraft(draft);
    setFieldErrors(errors);
    setMessage('');
    if (Object.keys(errors).length) {
      event.currentTarget.elements.namedItem(Object.keys(errors)[0])?.focus();
      return;
    }

    locked.current = true;
    setPending(true);
    let confirmed = false;
    try {
      await endpoints.createSupplier({
        ...draft,
        name: draft.name.trim(),
        phone: draft.phone.trim(),
      });
      confirmed = true;
    } catch (error) {
      if (error?.beforeDispatch) {
        setMessage('Не вдалося підготувати запит. Спробуйте ще раз.');
      } else if (error?.status === 422) {
        setFieldErrors(error.fieldErrors ?? {});
        setMessage('Перевірте дані постачальника та повторіть збереження.');
      } else if (error?.status === 403) {
        setMessage('Доступ заборонено або не вдалося підтвердити запит.');
      } else if (error?.status === 400 || error?.status === 415) {
        setMessage('Сервіс відхилив запит. Перевірте дані постачальника.');
      } else if (error?.status !== 401) {
        setUncertain(true);
        setMessage(
          'Постачальник міг бути створений. Перевірте каталог перед новою спробою.',
        );
      }
    } finally {
      locked.current = false;
      setPending(false);
    }
    if (confirmed) onCreated();
  }

  return (
    <form className={styles.supplierForm} onSubmit={submit} noValidate>
      <h2 ref={heading} tabIndex={-1}>
        Новий постачальник
      </h2>
      <fieldset
        className={styles.formFields}
        disabled={pending || uncertain}
        aria-label="Дані постачальника"
      >
        {fields.map(({ name, label, min, step, optional }) => {
          const id = `new-supplier-${name}`;
          const error = fieldErrors[name];
          return (
            <div className={styles.supplierField} key={name}>
              <label htmlFor={id}>{label}</label>
              <input
                id={id}
                name={name}
                required={!optional}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
                type={min === undefined ? 'text' : 'number'}
                min={min}
                step={step}
              />
              {error && (
                <span
                  className={styles.errorText}
                  id={`${id}-error`}
                  role="alert"
                >
                  {error}
                </span>
              )}
            </div>
          );
        })}
      </fieldset>
      {message && (
        <p className={styles.errorText} role="alert">
          {message}
        </p>
      )}
      <div className={styles.formActions}>
        {uncertain ? (
          <button
            type="button"
            className={styles.primaryButton}
            onClick={onCheckCatalog}
          >
            Перевірити каталог
          </button>
        ) : (
          <>
            <button
              type="submit"
              className={styles.primaryButton}
              disabled={pending}
            >
              {pending ? 'Збереження…' : 'Зберегти постачальника'}
            </button>
            <button
              type="button"
              className={styles.clearButton}
              disabled={pending}
              onClick={onCancel}
            >
              Скасувати
            </button>
          </>
        )}
      </div>
    </form>
  );
}
