import test from 'node:test';
import assert from 'node:assert/strict';
import { bump, plan } from './release.mjs';

const next = (messages, tags = ['v1.2.3'], beta = false) =>
  plan({ messagesSince: () => messages, tags, beta, initial: '0.1.0' });

test('first release uses the project version and maintenance alone skips publishing', () => {
  assert.equal(next(['feat: ship Melani'], []), '0.1.0');
  assert.equal(next(['docs: update README', 'ci: adjust runners', 'unstructured message']), '');
  assert.equal(next([]), '');
});
test('highest conventional commit change wins', () => {
  assert.equal(next(['fix(ui): restore tabs']), '1.2.4');
  assert.equal(next(['perf: reduce memory']), '1.2.4');
  assert.equal(next(['feat(editor): add tables', 'fix: reload']), '1.3.0');
  assert.equal(next(['feat: new mode', 'refactor(api)!: remove old API']), '2.0.0');
  assert.equal(next(['fix: change format\n\nBREAKING CHANGE: migrate documents']), '2.0.0');
  assert.equal(bump(['Merge pull request #10\n\nfeat: duplicate subject']), 0);
});
test('beta increments independently and stable counts all changes since stable', () => {
  const tags = ['v1.3.0-beta.2', 'v1.2.3'];
  assert.equal(next(['feat: add tables'], ['v1.2.3'], true), '1.3.0-beta.1');
  assert.equal(next(['feat: add tables'], tags, true), '1.3.0-beta.3');
  assert.equal(next(['feat: add tables'], tags), '1.3.0');
  assert.equal(plan({ tags, beta: true, messagesSince: tag => tag === tags[0] ? [] : ['feat: add tables'] }), '');
});
