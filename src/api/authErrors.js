const problems = {
  BAD_REQUEST: [400, 'Не вдалося надіслати запит. Спробуйте ще раз.'],
  INVALID_CREDENTIALS: [401, 'Неправильне ім’я користувача або пароль.'],
  SESSION_REQUIRED: [401, 'Увійдіть, щоб продовжити.'],
  CSRF_REJECTED: [403, 'Не вдалося підтвердити запит. Спробуйте ще раз.'],
  FORBIDDEN: [403, 'У вас немає доступу до цієї дії.'],
  RECOVERY_LINK_UNUSABLE: [
    410,
    'Посилання недійсне. Запитайте нове посилання.',
  ],
  REQUEST_TOO_LARGE: [413, 'Запит завеликий. Перевірте введені дані.'],
  UNSUPPORTED_MEDIA_TYPE: [415, 'Не вдалося обробити формат запиту.'],
  VALIDATION_FAILED: [422, 'Перевірте введені дані.'],
  RATE_LIMITED: [429, 'Забагато спроб. Зачекайте та спробуйте ще раз.'],
  INTERNAL_ERROR: [500, 'Сталася помилка. Спробуйте ще раз.'],
  SERVICE_UNAVAILABLE: [
    503,
    'Сервіс тимчасово недоступний. Спробуйте пізніше.',
  ],
};

const fields = ['username', 'email', 'password', 'passwordConfirmation'];
const validationMessages = {
  REQUIRED: 'Заповніть це поле.',
  INVALID_FORMAT: 'Перевірте формат введених даних.',
  TOO_SHORT: 'Значення закоротке.',
  TOO_LONG: 'Значення задовге.',
  ALL_DECIMAL_DIGITS: 'Пароль не може складатися лише з цифр.',
  ALL_WHITESPACE: 'Пароль не може складатися лише з пробільних символів.',
  MISMATCH: 'Паролі не збігаються.',
  INVALID_UNICODE: 'Введіть коректні символи.',
};

function hasValidFieldErrorShape(errors) {
  if (!errors || typeof errors !== 'object' || Array.isArray(errors)) {
    return false;
  }
  const values = Object.values(errors);
  return (
    values.length > 0 &&
    values.every(
      (codes) =>
        Array.isArray(codes) &&
        codes.length > 0 &&
        new Set(codes).size === codes.length &&
        codes.every(
          (code) =>
            typeof code === 'string' && Object.hasOwn(validationMessages, code),
        ),
    )
  );
}

function mapValidationFields(errors) {
  const entries = [];
  for (const field of fields) {
    const codes = errors?.[field];
    if (!Array.isArray(codes)) continue;
    entries.push([field, codes.map((code) => validationMessages[code])]);
  }
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function positiveSeconds(value) {
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

export function parseAuthProblem(body) {
  // Match complete strings so property-like text in a value is left intact.
  // Inspect number tokens before JSON.parse can round a fraction to an integer.
  const stringOrNumericProperty =
    /("(?:[^"\\]|\\[\s\S])*")(?:(\s*:\s*)(-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)(?=[ \t\r\n]*[,}]))?/g;
  const checkedBody = body.replace(
    stringOrNumericProperty,
    (token, quotedKey, separator, number) => {
      if (number === undefined) return token;
      const key = JSON.parse(quotedKey);
      if (key !== 'status' && key !== 'retryAfterSeconds') return token;

      const replacement = quotedKey + separator + 'null';
      if (positiveSeconds(Number(number)) === undefined) return replacement;

      const [mantissa, exponent = '0'] = number.split(/[eE]/);
      const [whole, fraction = ''] = mantissa.split('.');
      const trailingZeros = /[1-9](0*)$/.exec(whole + fraction)[1].length;
      return Number(exponent) + trailingZeros >= fraction.length
        ? token
        : replacement;
    },
  );
  return JSON.parse(checkedBody);
}

function isUriReference(value) {
  if (
    typeof value !== 'string' ||
    /[^a-z0-9._~!$&'()*+,;=:@/?#[\]%-]/i.test(value) ||
    /%(?![a-f0-9]{2})/i.test(value)
  ) {
    return false;
  }

  // URI references allow relative paths and opaque schemes such as about:.
  const [, scheme, authority, path, suffix] =
    /^(?:([a-z][a-z0-9+.-]*):)?(?:\/\/([^/?#]*))?([^?#]*)(.*)$/i.exec(value);
  if (
    (!scheme && !authority && path.split('/')[0].includes(':')) ||
    /[[\]]/.test(path + suffix) ||
    /#.*#/.test(suffix)
  ) {
    return false;
  }
  if (authority === undefined) return true;

  const host = /^(?:[^@[\]]*@)?(\[[^\]]+\]|[^:@[\]]*)(?::[0-9]*)?$/.exec(
    authority,
  )?.[1];
  if (host === undefined) return false;
  if (!host.startsWith('[')) return true;
  if (/^\[v[0-9a-f]+\.[a-z0-9._~!$&'()*+,;=:-]+\]$/i.test(host)) return true;
  try {
    new globalThis.URL(`http://${host}`);
    return true;
  } catch {
    return false;
  }
}

function hasValidRetry(problem) {
  const retry = problem?.retry;
  return (
    retry !== null &&
    typeof retry === 'object' &&
    !Array.isArray(retry) &&
    Object.hasOwn(retry, 'retryAfterSeconds') &&
    Object.keys(retry).length === 1 &&
    positiveSeconds(retry.retryAfterSeconds) !== undefined
  );
}

export function isRecognizedAuthProblem(status, problem) {
  const candidate = problem?.code;
  return (
    typeof candidate === 'string' &&
    Object.hasOwn(problems, candidate) &&
    problems[candidate][0] === status &&
    problem.status === status &&
    isUriReference(problem.type) &&
    typeof problem.title === 'string' &&
    (!Object.hasOwn(problem, 'detail') || typeof problem.detail === 'string') &&
    (!Object.hasOwn(problem, 'fieldErrors') ||
      hasValidFieldErrorShape(problem.fieldErrors)) &&
    ((status !== 429 && !Object.hasOwn(problem, 'retry')) ||
      hasValidRetry(problem))
  );
}

export function mapAuthError(status, problem, retryAfter, recoveryRequest) {
  const candidate = problem?.code;
  const bodySeconds = hasValidRetry(problem)
    ? problem.retry.retryAfterSeconds
    : undefined;
  const recognized = isRecognizedAuthProblem(status, problem);

  const fieldErrors =
    recognized && candidate === 'VALIDATION_FAILED'
      ? mapValidationFields(problem.fieldErrors)
      : undefined;
  const code =
    recognized && (candidate !== 'VALIDATION_FAILED' || fieldErrors)
      ? candidate
      : undefined;

  let retryAfterSeconds;
  let retryInconsistent;
  if (status === 429) {
    const header =
      typeof retryAfter === 'string' && /^\d+$/.test(retryAfter)
        ? positiveSeconds(Number(retryAfter))
        : undefined;
    retryInconsistent =
      header !== undefined &&
      bodySeconds !== undefined &&
      header !== bodySeconds;
    retryAfterSeconds =
      Math.max(header ?? 0, bodySeconds ?? 0) ||
      (recoveryRequest ? 60 : undefined);
  }

  const fallback =
    status === 429
      ? problems.RATE_LIMITED[1]
      : 'Не вдалося виконати запит. Спробуйте ще раз.';
  return {
    code,
    message: code ? problems[code][1] : fallback,
    fieldErrors,
    fieldCodes: fieldErrors
      ? Object.fromEntries(
          Object.keys(fieldErrors).map((field) => [
            field,
            problem.fieldErrors[field],
          ]),
        )
      : undefined,
    retryAfterSeconds,
    retryInconsistent,
  };
}
