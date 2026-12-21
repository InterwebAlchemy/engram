import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { NodeAdapter } from './adapters/node.js';
import { extractSectionBody } from './memory-helpers.js';
import { MemoryManager } from './memory.js';
import { estimateTokens } from './tokenizer.js';
import { handleContextTool } from './tools/memory-handlers.js';
import { defaultMemoryConfig, MemoryState, MemoryType } from './types.js';
import { VaultNote } from './vault.js';

const CONTEXT_HEADING = /^## Context$/u;

test('extractSectionBody keeps sub-headings and stops at the next same-level heading', () => {
  const content = '## Context\n\n### Anchors\nFirst.\n\n### Rules\nSecond.\n\n## Todo\n- [ ] Third';

  assert.equal(
    extractSectionBody(content, CONTEXT_HEADING),
    '### Anchors\nFirst.\n\n### Rules\nSecond.',
  );
});

test('extractSectionBody stops at a higher-level heading', () => {
  assert.equal(extractSectionBody('## Context\nBody.\n# Other\nNo.', CONTEXT_HEADING), 'Body.');
});

test('context load output, headings and footer included, stays within token_budget', async (t) => {
  const vaultRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'engram-context-load-'));
  t.after(async () => {
    await fs.rm(vaultRoot, { recursive: true, force: true });
  });
  const adapter = new NodeAdapter();
  const now = new Date().toISOString();
  for (let index = 0; index < 40; index += 1) {
    await VaultNote.create(
      adapter,
      path.join(vaultRoot, 'engram', `memory/facts/a-long-descriptive-memory-slug-for-budget-checks-${index}.md`),
      {
        type: MemoryType.Fact,
        created: now,
        updated: now,
        memory_state: MemoryState.Remembered,
        summary: `Short summary ${index}`,
      },
      'Body',
    );
  }
  const manager = new MemoryManager(adapter, defaultMemoryConfig(vaultRoot, 'integrated'));

  const budget = 500;
  const response = await handleContextTool(manager, {
    action: 'load',
    query: 'session focus',
    token_budget: budget,
  });
  const text = response.content.map((part) => part.text).join('');

  assert.match(text, /### memory:facts\//u);
  assert.ok(estimateTokens(text) <= budget, `expected <= ${budget}, got ${estimateTokens(text)}`);
});
