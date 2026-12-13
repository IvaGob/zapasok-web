import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { Buffer } from 'node:buffer';
import { Console } from 'node:console';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import {
  shellCaptureManifestName,
  shellCaptures,
  shellContext,
  shellRepeatManifestName,
  shellTime,
  shellUrl,
} from './shellCapture.js';

const shellConsole = new Console({
  stdout: process.stdout,
  stderr: process.stderr,
});

const REFERENCE_ENVIRONMENT = {
  osRelease: 'Ubuntu 26.04.1 LTS',
  platform: 'linux',
  architecture: 'x86_64',
  playwright: '1.65.1',
  chromiumRevision: '1255',
  ...shellContext,
};

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function pngDimensions(buffer) {
  if (
    buffer.length < 24 ||
    !buffer.subarray(0, 8).equals(PNG_SIGNATURE) ||
    buffer.toString('ascii', 12, 16) !== 'IHDR'
  ) {
    return null;
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function fail(errors, message) {
  errors.push(message);
}

export function validateShellCandidates(candidateDir) {
  const errors = [];
  const dir = resolve(candidateDir);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    return { ok: false, errors: [`candidate directory missing: ${dir}`], dir };
  }

  const expectedNames = [
    ...shellCaptures.map((capture) => capture.name),
    shellCaptureManifestName,
    shellRepeatManifestName,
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

  const manifests = new Map();
  for (const [manifestName, repeatCapture] of [
    [shellCaptureManifestName, false],
    [shellRepeatManifestName, true],
  ]) {
    const manifestPath = resolve(dir, manifestName);
    if (!existsSync(manifestPath)) {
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
    manifests.set(manifestName, manifest);

    if (manifest.kind !== 'shell-candidate-manifest') {
      fail(errors, `${manifestName}: kind must be shell-candidate-manifest`);
    }
    if (manifest.repeatCapture !== repeatCapture) {
      fail(
        errors,
        `${manifestName}: repeatCapture must be ${repeatCapture}, got ${manifest.repeatCapture}`,
      );
    }
    const expectedCaptureIndex = repeatCapture ? 2 : 1;
    if (manifest.captureIndex !== expectedCaptureIndex) {
      fail(
        errors,
        `${manifestName}: captureIndex must be ${expectedCaptureIndex}, got ${manifest.captureIndex}`,
      );
    }
    for (const [key, expected] of Object.entries(REFERENCE_ENVIRONMENT)) {
      const actual = manifest.environment?.[key];
      if (actual !== expected) {
        fail(
          errors,
          `${manifestName}: environment.${key} must be ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
        );
      }
    }
    if (
      typeof manifest.environment?.chromium !== 'string' ||
      manifest.environment.chromium.length === 0
    ) {
      fail(errors, `${manifestName}: environment.chromium missing`);
    }
    if (!Array.isArray(manifest.captures)) {
      fail(errors, `${manifestName}: captures must be an array`);
      continue;
    }
    const manifestNames = manifest.captures.map((entry) => entry?.name).sort();
    const expectedCaptureNames = shellCaptures.map((c) => c.name).sort();
    if (
      JSON.stringify(manifestNames) !== JSON.stringify(expectedCaptureNames)
    ) {
      fail(
        errors,
        `${manifestName}: capture names mismatch: expected [${expectedCaptureNames.join(', ')}], got [${manifestNames.join(', ')}]`,
      );
    }
    for (const capture of shellCaptures) {
      const entry = manifest.captures.find(
        (item) => item?.name === capture.name,
      );
      if (!entry) {
        fail(errors, `${manifestName}: missing capture entry ${capture.name}`);
        continue;
      }
      const checks = [
        ['width', capture.viewport.width],
        ['height', capture.viewport.height],
        ['navigation', capture.navigation],
        ['target', 'viewport'],
        ['url', shellUrl],
        ['role', 'owner'],
        ['clock', shellTime],
        ['repeat', repeatCapture],
      ];
      for (const [key, expected] of checks) {
        if (entry[key] !== expected) {
          fail(
            errors,
            `${manifestName}:${capture.name}: ${key} must be ${JSON.stringify(expected)}, got ${JSON.stringify(entry[key])}`,
          );
        }
      }
      if (
        entry.viewport?.width !== capture.viewport.width ||
        entry.viewport?.height !== capture.viewport.height
      ) {
        fail(
          errors,
          `${manifestName}:${capture.name}: viewport mapping mismatch`,
        );
      }
      for (const [key, expected] of Object.entries(shellContext)) {
        if (entry[key] !== expected) {
          fail(
            errors,
            `${manifestName}:${capture.name}: context ${key} must be ${JSON.stringify(expected)}, got ${JSON.stringify(entry[key])}`,
          );
        }
      }
    }
  }

  const hashesByName = new Map();
  for (const capture of shellCaptures) {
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
    const digest = sha256(buffer);
    hashesByName.set(capture.name, digest);
    for (const manifestName of [
      shellCaptureManifestName,
      shellRepeatManifestName,
    ]) {
      const manifest = manifests.get(manifestName);
      const entry = manifest?.captures?.find(
        (item) => item?.name === capture.name,
      );
      if (entry && entry.sha256 !== digest) {
        fail(
          errors,
          `${manifestName}:${capture.name}: sha256 mismatch: manifest ${entry.sha256}, file ${digest}`,
        );
      }
      if (
        entry &&
        (entry.width !== dimensions?.width ||
          entry.height !== dimensions?.height)
      ) {
        fail(
          errors,
          `${manifestName}:${capture.name}: manifest dimensions mismatch`,
        );
      }
    }
  }

  const first = manifests.get(shellCaptureManifestName);
  const repeat = manifests.get(shellRepeatManifestName);
  if (first && repeat) {
    for (const capture of shellCaptures) {
      const firstEntry = first.captures?.find(
        (item) => item?.name === capture.name,
      );
      const repeatEntry = repeat.captures?.find(
        (item) => item?.name === capture.name,
      );
      if (firstEntry?.sha256 !== repeatEntry?.sha256) {
        fail(
          errors,
          `${capture.name}: repeat stability mismatch: capture ${firstEntry?.sha256}, repeat ${repeatEntry?.sha256}`,
        );
      }
      const firstEnv = first.environment ?? {};
      const repeatEnv = repeat.environment ?? {};
      for (const key of Object.keys(REFERENCE_ENVIRONMENT)) {
        if (firstEnv[key] !== repeatEnv[key]) {
          fail(
            errors,
            `${capture.name}: environment drift on ${key} between captures`,
          );
        }
      }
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
    new URL('../../.sdd/artifacts/shell-signout/', import.meta.url),
  );
  const candidateDir = process.argv[2] ?? defaultDir;
  const result = validateShellCandidates(candidateDir);
  if (!result.ok) {
    shellConsole.error(`Shell candidate integrity FAILED for ${result.dir}:`);
    for (const error of result.errors) {
      shellConsole.error(`- ${error}`);
    }
    process.exit(1);
  }
  shellConsole.log(`Shell candidate integrity OK: ${result.dir}`);
  shellConsole.log(JSON.stringify(result.hashes, null, 2));
  shellConsole.log(`validated file: ${basename(result.dir)}`);
}
