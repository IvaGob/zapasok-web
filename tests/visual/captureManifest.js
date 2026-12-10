import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { shellContext } from './shellCapture.js';

// Shared capture-evidence manifest support. The shell validator
// (validateShellCandidates.js) predates this module and stays untouched;
// auth candidates and their reproducibility checks build and validate
// manifests through these helpers so the rules live in one place.

export const AUTH_CAPTURE_KIND = 'auth-capture-manifest';

export const REFERENCE_ENVIRONMENT = {
  osRelease: 'Ubuntu 26.04.1 LTS',
  platform: 'linux',
  architecture: 'x86_64',
  playwright: '1.65.1',
  chromiumRevision: '1255',
  ...shellContext,
};

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function pngDimensions(buffer) {
  if (
    buffer.length < 24 ||
    !buffer.subarray(0, 8).equals(PNG_SIGNATURE) ||
    buffer.toString('ascii', 12, 16) !== 'IHDR'
  ) {
    return null;
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

export function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export function buildCaptureManifest({
  kind,
  environment,
  captures,
  repeatCapture = false,
  captureIndex = 1,
  generatedAt = new Date().toISOString(),
}) {
  return {
    schemaVersion: 1,
    kind,
    repeatCapture,
    captureIndex,
    generatedAt,
    environment,
    captures,
  };
}

function fail(errors, message) {
  errors.push(message);
}

export function validateCaptureManifest(manifest, options = {}) {
  const {
    expectedCaptures = [],
    context = {},
    forbiddenLiterals = [],
  } = options;
  const errors = [];
  if (!manifest || typeof manifest !== 'object') {
    return ['manifest must be an object'];
  }
  if (manifest.schemaVersion !== 1) {
    fail(errors, `schemaVersion must be 1, got ${manifest.schemaVersion}`);
  }
  if (manifest.kind !== AUTH_CAPTURE_KIND) {
    fail(errors, `kind must be ${AUTH_CAPTURE_KIND}, got ${manifest.kind}`);
  }
  for (const [key, expected] of Object.entries(REFERENCE_ENVIRONMENT)) {
    const actual = manifest.environment?.[key];
    if (actual !== expected) {
      fail(
        errors,
        `environment.${key} must be ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
      );
    }
  }
  if (
    typeof manifest.environment?.chromium !== 'string' ||
    manifest.environment.chromium.length === 0
  ) {
    fail(errors, 'environment.chromium missing');
  }
  if (!Array.isArray(manifest.captures)) {
    fail(errors, 'captures must be an array');
    return errors;
  }
  const expectedNames = expectedCaptures.map((capture) => capture.name).sort();
  const actualNames = manifest.captures.map((entry) => entry?.name).sort();
  if (JSON.stringify(actualNames) !== JSON.stringify(expectedNames)) {
    fail(
      errors,
      `capture names mismatch: expected [${expectedNames.join(', ')}], got [${actualNames.join(', ')}]`,
    );
  }
  for (const expected of expectedCaptures) {
    const entry = manifest.captures.find(
      (item) => item?.name === expected.name,
    );
    if (!entry) {
      fail(errors, `missing capture entry ${expected.name}`);
      continue;
    }
    const checks = [
      ['width', expected.viewport.width],
      ['height', expected.viewport.height],
      ['view', expected.view],
      ['heading', expected.heading],
      ['url', expected.path],
      ['role', 'anonymous'],
      ['clock', expected.clock],
      ['target', 'viewport'],
    ];
    for (const [key, value] of checks) {
      if (entry[key] !== value) {
        fail(
          errors,
          `${expected.name}: ${key} must be ${JSON.stringify(value)}, got ${JSON.stringify(entry[key])}`,
        );
      }
    }
    if (
      entry.viewport?.width !== expected.viewport.width ||
      entry.viewport?.height !== expected.viewport.height
    ) {
      fail(errors, `${expected.name}: viewport mapping mismatch`);
    }
    if (
      typeof entry.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(entry.sha256)
    ) {
      fail(
        errors,
        `${expected.name}: sha256 must be 64 lowercase hex characters`,
      );
    }
    for (const [key, value] of Object.entries(context)) {
      if (entry[key] !== value) {
        fail(
          errors,
          `${expected.name}: context ${key} must be ${JSON.stringify(value)}, got ${JSON.stringify(entry[key])}`,
        );
      }
    }
  }
  const serialized = JSON.stringify(manifest);
  for (const literal of forbiddenLiterals) {
    if (literal && serialized.includes(literal)) {
      fail(
        errors,
        'manifest must not contain a forbidden literal (token, address, or password)',
      );
    }
  }
  return errors;
}
