import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { Console } from 'node:console';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { authCaptures } from './authCapture.js';
import { pngDimensions, sha256Hex } from './captureManifest.js';

// Read-only check for adopted auth baselines (prepared in T026,
// used by T027 human-approved adoption). Compares each adopted PNG
// under tests/visual/baselines/auth/ against the reviewed candidate
// hashes recorded in both capture and repeat manifests. Never
// writes baselines; directory arguments allow isolated exercise.

const authConsole = new Console({
  stdout: process.stdout,
  stderr: process.stderr,
});
const captureManifestName = 'capture-manifest.json';
const repeatManifestName = 'repeat-manifest.json';

function fail(errors, message) {
  errors.push(message);
}

export function validateAuthAdoption(adoptedDir, candidateDir) {
  const errors = [];
  const adopted = resolve(adoptedDir);
  const candidates = resolve(candidateDir);
  if (!existsSync(adopted) || !statSync(adopted).isDirectory()) {
    return { ok: false, errors: [`adopted directory missing: ${adopted}`] };
  }
  if (!existsSync(candidates) || !statSync(candidates).isDirectory()) {
    return {
      ok: false,
      errors: [`candidate directory missing: ${candidates}`],
    };
  }
  const expectedNames = authCaptures.map((capture) => capture.name).sort();
  const actualNames = readdirSync(adopted)
    .filter((name) => statSync(resolve(adopted, name)).isFile())
    .sort();
  if (JSON.stringify(actualNames) !== JSON.stringify(expectedNames)) {
    fail(
      errors,
      `exact adopted set mismatch: expected [${expectedNames.join(', ')}], got [${actualNames.join(', ')}]`,
    );
  }
  const candidateHashes = new Map();
  for (const manifestName of [captureManifestName, repeatManifestName]) {
    const manifestPath = resolve(candidates, manifestName);
    if (!existsSync(manifestPath)) {
      fail(errors, `candidate manifest missing: ${manifestName}`);
      continue;
    }
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    } catch (error) {
      fail(
        errors,
        `candidate manifest not valid JSON (${manifestName}): ${error.message}`,
      );
      continue;
    }
    for (const entry of manifest.captures ?? []) {
      if (!entry?.name || typeof entry.sha256 !== 'string') continue;
      const previous = candidateHashes.get(entry.name);
      if (previous && previous !== entry.sha256) {
        fail(errors, `${entry.name}: candidate manifests disagree on sha256`);
      }
      candidateHashes.set(entry.name, entry.sha256);
    }
  }
  const hashes = {};
  for (const capture of authCaptures) {
    const pngPath = resolve(adopted, capture.name);
    if (!existsSync(pngPath)) {
      fail(errors, `adopted PNG missing: ${capture.name}`);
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
    hashes[capture.name] = digest;
    const expected = candidateHashes.get(capture.name);
    if (!expected) {
      fail(errors, `${capture.name}: no candidate hash in manifests`);
    } else if (expected !== digest) {
      fail(
        errors,
        `${capture.name}: adopted sha256 mismatch: candidate ${expected}, adopted ${digest}`,
      );
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    adoptedDir: adopted,
    candidateDir: candidates,
    hashes,
  };
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const defaultAdopted = fileURLToPath(
    new URL('./baselines/auth/', import.meta.url),
  );
  const defaultCandidates = fileURLToPath(
    new URL('../../.sdd/artifacts/auth/', import.meta.url),
  );
  const result = validateAuthAdoption(
    process.argv[2] ?? defaultAdopted,
    process.argv[3] ?? defaultCandidates,
  );
  if (!result.ok) {
    authConsole.error('Auth adoption integrity FAILED:');
    for (const error of result.errors) authConsole.error(`- ${error}`);
    process.exit(1);
  }
  authConsole.log(`Auth adoption integrity OK: ${result.adoptedDir}`);
  authConsole.log(JSON.stringify(result.hashes, null, 2));
  authConsole.log(`validated file: ${basename(result.adoptedDir)}`);
}
