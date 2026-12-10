// Fehlerarten der Modell-Anbieter werden erkannt und in verständliche Sätze übersetzt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyError, friendlyError, LlmError } from '../server/llm.js';

test('Fehlerarten werden erkannt', () => {
  assert.equal(classifyError(429, 'Rate limit reached'), 'limit');
  assert.equal(classifyError(200, 'You have hit your usage limit'), 'limit');
  assert.equal(classifyError(429, '{"error":{"code":"insufficient_quota"}}'), 'credits');
  assert.equal(classifyError(402, 'Payment Required'), 'credits');
  assert.equal(classifyError(400, 'Your credit balance is too low'), 'credits');
  assert.equal(classifyError(401, 'Incorrect API key provided'), 'auth');
  assert.equal(classifyError(404, "model 'qwen9' not found"), 'model');
  assert.equal(classifyError(400, "This model's maximum context length is 8192 tokens"), 'context');
  assert.equal(classifyError(529, 'Overloaded'), 'overloaded');
  assert.equal(classifyError(400, 'irgendwas'), 'other');
});

test('Limit und Guthaben stoppen den Chat (limited), andere Fehler nicht', () => {
  assert.equal(new LlmError('x', { kind: 'limit' }).limited, true);
  assert.equal(new LlmError('x', { kind: 'credits' }).limited, true);
  assert.equal(new LlmError('x', { kind: 'auth' }).limited, false);
});

test('Meldungen sind Sätze ohne Statuscode', () => {
  for (const k of ['limit', 'credits', 'auth', 'model', 'context', 'overloaded', 'connection', 'other']) {
    const m = friendlyError(k);
    assert.ok(m.length > 30 && !/\b[45]\d\d\b/.test(m), k);
  }
  assert.match(friendlyError('limit', '18:30'), /wieder ab 18:30 Uhr/);
});
