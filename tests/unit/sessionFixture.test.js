import { expect, it } from 'vitest';
import { resolveMockRole } from '../../src/api/mocks/sessionFixture.js';

it.each([
  ['anonymous', null],
  ['employee', 'Employee'],
  ['owner', 'Owner'],
  [undefined, null],
  ['', null],
  ['administrator', null],
  ['Owner', null],
  [' owner ', null],
  ['constructor', null],
])('resolves launch role %j to %j', (value, expected) => {
  expect(resolveMockRole(value)).toBe(expected);
});
