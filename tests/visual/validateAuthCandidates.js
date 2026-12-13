import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { Console } from 'node:console';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import {
  AUTH_SYNTHETIC_EMAIL,
  AUTH_SYNTHETIC_PASSWORD,
  AUTH_SYNTHETIC_TOKEN,
  authCaptures,
  authContext,
} from './authCapture.js';
import {
  AUTH_CAPTURE_KIND,
  REFERENCE_ENVIRONMENT,
  pngDimensions,
  sha256Hex,
  validateCaptureManifest,
} from './captureManifest.js';
import { compareAuthPngs } from './authPixels.js';

// Read-only integrity check for the auth candidate set (T025/T026).
// Verifies both isolated captures: exact file set, dimensions,
// SHA-256 against each capture's own manifest, pixel stability, environment
// drift, and scenario mapping via validateCaptureManifest.

const authConsole = new Console({
  stdout: process.stdout,
  stderr: process.stderr,
});

const captureManifestName = 'capture-manifest.json';
const repeatManifestName = 'repeat-manifest.json';

function fail(errors, message) {
  errors.push(message);
}

export function validateAuthCandidates(candidateDir) {
  const errors = [];
  const dir = resolve(candidateDir);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    return { ok: false, errors: [`candidate directory missing: ${dir}`], dir };
  }

  const expectedNames = [
    ...authCaptures.map((capture) => capture.name),
    captureManifestName,
    repeatManifestName,
    'repeat',
  ].sort();
  const actualNames = readdirSync(dir).sort();
  if (JSON.stringify(actualNames) !== JSON.stringify(expectedNames)) {
    fail(
      errors,
      `exact output set mismatch: expected [${expectedNames.join(', ')}], got [${actualNames.join(', ')}]`,
    );
  }

  const repeatDir = resolve(dir, 'repeat');
  const pngNames = authCaptures.map((capture) => capture.name).sort();
  if (!existsSync(repeatDir) || !statSync(repeatDir).isDirectory()) {
    fail(errors, 'repeat directory missing or invalid');
  } else if (
    JSON.stringify(readdirSync(repeatDir).sort()) !== JSON.stringify(pngNames)
  ) {
    fail(errors, 'exact repeat PNG set mismatch');
  }

  const manifests = new Map();
  for (const [manifestName, repeatCapture] of [
    [captureManifestName, false],
    [repeatManifestName, true],
  ]) {
    const manifestPath = resolve(dir, manifestName);
    if (!existsSync(manifestPath) || !statSync(manifestPath).isFile()) {
      fail(errors, `manifest missing: ${manifestName}`);
      continue;
    }
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    } catch (error) {
      fail(
        errors,
        `manifest is not valid JSON (${manifestName}): ${error.message}`,
      );
      continue;
    }
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
      fail(errors, `${manifestName}: manifest must be an object`);
      continue;
    }
    manifests.set(manifestName, manifest);
    if (manifest.kind !== AUTH_CAPTURE_KIND) {
      fail(errors, `${manifestName}: kind must be ${AUTH_CAPTURE_KIND}`);
    }
    if (manifest.repeatCapture !== repeatCapture) {
      fail(
        errors,
        `${manifestName}: repeatCapture must be ${repeatCapture}, got ${manifest.repeatCapture}`,
      );
    }
    const expectedIndex = repeatCapture ? 2 : 1;
    if (manifest.captureIndex !== expectedIndex) {
      fail(
        errors,
        `${manifestName}: captureIndex must be ${expectedIndex}, got ${manifest.captureIndex}`,
      );
    }
    for (const error of validateCaptureManifest(manifest, {
      expectedCaptures: authCaptures,
      context: authContext,
      forbiddenLiterals: [
        AUTH_SYNTHETIC_TOKEN,
        AUTH_SYNTHETIC_EMAIL,
        AUTH_SYNTHETIC_PASSWORD,
      ],
    })) {
      fail(errors, `${manifestName}: ${error}`);
    }
    if (Array.isArray(manifest.captures)) {
      for (const entry of manifest.captures) {
        if (entry?.repeat !== repeatCapture) {
          fail(
            errors,
            `${manifestName}:${entry?.name}: repeat must be ${repeatCapture}, got ${entry?.repeat}`,
          );
        }
      }
    }
  }

  const hashesByName = new Map();
  const differences = {};
  for (const capture of authCaptures) {
    const buffers = [];
    for (const [manifestName, imageDir] of [
      [captureManifestName, dir],
      [repeatManifestName, repeatDir],
    ]) {
      const pngPath = resolve(imageDir, capture.name);
      if (!existsSync(pngPath) || !statSync(pngPath).isFile()) {
        fail(errors, `${manifestName}: PNG missing: ${capture.name}`);
        continue;
      }
      const buffer = readFileSync(pngPath);
      buffers.push(buffer);
      const dimensions = pngDimensions(buffer);
      if (
        !dimensions ||
        dimensions.width !== capture.viewport.width ||
        dimensions.height !== capture.viewport.height
      ) {
        fail(errors, `${manifestName}:${capture.name}: invalid PNG dimensions`);
        continue;
      }
      const digest = sha256Hex(buffer);
      if (manifestName === captureManifestName) {
        hashesByName.set(capture.name, digest);
      }
      const entries = manifests.get(manifestName)?.captures;
      const entry = Array.isArray(entries)
        ? entries.find((item) => item?.name === capture.name)
        : undefined;
      if (!entry || entry.sha256 !== digest) {
        fail(
          errors,
          `${manifestName}:${capture.name}: sha256 mismatch: manifest ${entry?.sha256}, file ${digest}`,
        );
      }
      if (
        entry &&
        (entry.width !== dimensions.width || entry.height !== dimensions.height)
      ) {
        fail(
          errors,
          `${manifestName}:${capture.name}: manifest dimensions mismatch`,
        );
      }
    }
    if (buffers.length === 2) {
      try {
        const comparison = compareAuthPngs(...buffers);
        differences[capture.name] = comparison;
        if (!comparison.ok) {
          fail(
            errors,
            `${capture.name}: repeat stability mismatch: ${comparison.changed} differing pixels, maximum ${comparison.maximum}`,
          );
        }
      } catch (error) {
        fail(
          errors,
          `${capture.name}: PNG comparison failed: ${error.message}`,
        );
      }
    }
  }

  const first = manifests.get(captureManifestName);
  const repeat = manifests.get(repeatManifestName);
  if (first && repeat) {
    for (const key of Object.keys(REFERENCE_ENVIRONMENT)) {
      if (first.environment?.[key] !== repeat.environment?.[key]) {
        fail(errors, `environment drift on ${key} between captures`);
      }
    }
    if (first.environment?.chromium !== repeat.environment?.chromium) {
      fail(errors, 'environment drift on chromium between captures');
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    dir,
    hashes: Object.fromEntries(hashesByName),
    differences,
  };
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const defaultDir = fileURLToPath(
    new URL('../../.sdd/artifacts/auth/', import.meta.url),
  );
  const candidateDir = process.argv[2] ?? defaultDir;
  const result = validateAuthCandidates(candidateDir);
  if (!result.ok) {
    authConsole.error(`Auth candidate integrity FAILED for ${result.dir}:`);
    for (const error of result.errors) {
      authConsole.error(`- ${error}`);
    }
    process.exit(1);
  }
  authConsole.log(`Auth candidate integrity OK: ${result.dir}`);
  authConsole.log(JSON.stringify(result.hashes, null, 2));
  authConsole.log(JSON.stringify(result.differences, null, 2));
  authConsole.log(`validated file: ${basename(result.dir)}`);
}
