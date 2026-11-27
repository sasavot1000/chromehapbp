/**
 * Redirect policy: the subscription token must never hop to another host
 * without an explicit grant, and https must never downgrade to http.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideRedirect } from '../src/core/redirect.ts';

const base = new URL('https://sub.example.com/api/v1/subscribe?token=secret');

test('same-host redirect is followed, preserving the token in the path', () => {
  const decision = decideRedirect(base, '/files/config.yaml');
  assert.equal(decision.action, 'follow');
  if (decision.action !== 'follow') return;
  assert.equal(decision.url.hostname, 'sub.example.com');
  assert.equal(decision.url.pathname, '/files/config.yaml');
});

test('cross-host redirect requires a new permission instead of leaking the token', () => {
  const decision = decideRedirect(base, 'https://cdn.other.net/sub/abc');
  assert.equal(decision.action, 'needs-permission');
  if (decision.action !== 'needs-permission') return;
  assert.equal(decision.host, 'cdn.other.net');
  assert.equal(decision.pattern, 'https://cdn.other.net/*');
});

test('protocol downgrade and non-http schemes are blocked', () => {
  const downgrade = decideRedirect(base, 'http://sub.example.com/config');
  assert.equal(downgrade.action, 'blocked');

  const ftp = decideRedirect(base, 'ftp://sub.example.com/config');
  assert.equal(ftp.action, 'blocked');

  const file = decideRedirect(base, 'file:///etc/passwd');
  assert.equal(file.action, 'blocked');
});

test('garbage location is blocked, not thrown', () => {
  const decision = decideRedirect(base, 'http://[invalid');
  assert.equal(decision.action, 'blocked');
});

test('relative and protocol-relative redirects resolve against the current host', () => {
  const relative = decideRedirect(base, 'v2/config');
  assert.equal(relative.action, 'follow');

  const protocolRelative = decideRedirect(base, '//sub.example.com/other');
  assert.equal(protocolRelative.action, 'follow');
});
