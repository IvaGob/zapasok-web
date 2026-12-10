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
  pngDimensions,
  sha256Hex,
  validateCaptureManifest,
} from './captureManifest.js';

// Read-only integrity check for the single-capture auth candidate set
// (T025). T026 extends this to the repeat capture and stability
// comparison; this validator deliberately stays single-capture scoped.

const authConsole = new Console({
  stdout: process.stdout,
  stderr: process.stderr,
});

const captureManifestName = 'capture-manifest.json';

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
  ].sort();
  const actualNames = readdirSync(dir)
    .filter((name) => statSync(resolve(dir, name)).isFile())
    .sort();
  if (JSON.stringify(actualNames) !== JSON.stringify(expectedNames)) {
    fail(
      errors,
      `exact output set mismatch: expected [${expectedNames.join(', ')}], got [${actualNames.join(', ')}]`,
    );
  }

  const manifestPath = resolve(dir, captureManifestName);
  let manifest = null;
  if (!existsSync(manifestPath)) {
    fail(errors, `manifest missing: ${captureManifestName}`);
  } else {
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    } catch (error) {
      fail(
        errors,
        `manifest is not valid JSON (${captureManifestName}): ${error.message}`,
      );
    }
  }

  let entryByName = new Map();
  if (manifest) {
    if (manifest.kind !== AUTH_CAPTURE_KIND) {
      fail(errors, `${captureManifestName}: kind must be ${AUTH_CAPTURE_KIND}`);
    }
    if (manifest.repeatCapture !== false) {
      fail(
        errors,
        `${captureManifestName}: repeatCapture must be false, got ${manifest.repeatCapture}`,
      );
    }
    if (manifest.captureIndex !== 1) {
      fail(
        errors,
        `${captureManifestName}: captureIndex must be 1, got ${manifest.captureIndex}`,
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
      fail(errors, `${captureManifestName}: ${error}`);
    }
    if (Array.isArray(manifest.captures)) {
      entryByName = new Map(
        manifest.captures.map((entry) => [entry?.name, entry]),
      );
    }
  }

  const hashesByName = new Map();
  for (const capture of authCaptures) {
    const pngPath = resolve(dir, capture.name);
    if (!existsSync(pngPath)) {
      fail(errors, `PNG missing: ${capture.name}`);
      continue;
    }
    const buffer = readFileSync(pngPath);
    const dimensions = pngDimensions(buffer);
    if (
      !dimensions ||
      dimensions.width !== capture.viewport.width ||
      dimensions.height !== capture.viewport.height
    ) {
      fail(
        errors,
        `${capture.name}: dimensions must be ${capture.viewport.width}x${capture.viewport.height}, got ${dimensions ? `${dimensions.width}x${dimensions.height}` : 'invalid PNG'}`,
      );
    }
    const digest = sha256Hex(buffer);
    hashesByName.set(capture.name, digest);
    const entry = entryByName.get(capture.name);
    if (entry && entry.sha256 !== digest) {
      fail(
        errors,
        `${captureManifestName}:${capture.name}: sha256 mismatch: manifest ${entry.sha256}, file ${digest}`,
      );
    }
    if (
      entry &&
      dimensions &&
      (entry.width !== dimensions.width || entry.height !== dimensions.height)
    ) {
      fail(
        errors,
        `${captureManifestName}:${capture.name}: manifest dimensions mismatch`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    dir,
    hashes: Object.fromEntries(hashesByName),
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
  authConsole.log(`validated file: ${basename(result.dir)}`);
}
