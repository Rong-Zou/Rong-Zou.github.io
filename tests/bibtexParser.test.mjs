import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const load = createRequire(import.meta.url);
const source = readFileSync(new URL('../src/lib/bibtexParser.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
});
const parser = {};

// Keep the parser tests independent of Next.js and the site's filesystem config.
runInNewContext(outputText, {
  exports: parser,
  require: name => {
    if (name === './config') return { getConfig: () => ({ author: { name: 'Rong Zou' } }) };
    if (name === './i18n/config') return { getRuntimeI18nConfig: () => ({ enabled: false }) };
    return load(name);
  },
});

const parse = (author, fields = '') => parser.parseBibTeX(`@misc{example,
  title = {Example}, author = {${author}}, year = {2026}, ${fields}
}`)[0];

test('detects the site owner as first author in either BibTeX name format', () => {
  for (const author of ['Rong Zou and Someone Else', 'Zou, Rong and Else, Someone']) {
    assert.equal(parse(author).authorship, 'first');
  }
});

test('includes an explicitly marked co-first author who is listed second', () => {
  assert.equal(parse('Someone Else and Rong Zou', 'authorship = {co-first}').authorship, 'co-first');
});

test('preserves explicit co-first authorship when the owner is listed first', () => {
  assert.equal(parse('Rong Zou and Someone Else', 'authorship = {co-first}').authorship, 'co-first');
});

test('does not infer first authorship from display markers or other authors', () => {
  for (const author of ['Someone Else and Rong Zou*', 'Someone Else* and Rong Zou#', 'Someone Else and Rong Zou']) {
    assert.equal(parse(author).authorship, undefined);
  }
});

test('handles missing authors and unknown metadata without assigning first authorship', () => {
  assert.equal(parse('').authorship, undefined);
  assert.equal(parse('Someone Else and Rong Zou', 'authorship = {unknown}').authorship, undefined);
});

test('normalizes explicit metadata', () => {
  assert.equal(parse('Someone Else and Rong Zou', 'authorship = { CO-FIRST }').authorship, 'co-first');
});

test('keeps display metadata and author markers out of exported BibTeX', () => {
  const publication = parse('Someone Else* and Rong Zou*', 'authorship = {co-first}, url = {https://example.com/paper}, url_label = {CVF}');
  assert(!publication.bibtex.includes('authorship'));
  assert(!publication.bibtex.includes('url_label'));
  assert(!publication.bibtex.includes('*'));
  assert(publication.bibtex.includes('https://example.com/paper'));
  assert.equal(publication.urlLabel, 'CVF');
});

test('classifies the existing first/co-first papers without including collaborations', () => {
  const publications = parser.parseBibTeX(readFileSync(new URL('../content/publications.bib', import.meta.url), 'utf8'));
  const expected = {
    zou2026alive: 'first',
    mergaert2026spad: 'co-first',
    zou2026eventaided: 'co-first',
    zou2024retrieval: 'first',
    zou2023seeing: 'first',
    fedorchenko2026eventsama: undefined,
    hao2026lowlatency: undefined,
  };
  for (const [id, authorship] of Object.entries(expected)) {
    assert.equal(publications.find(p => p.id === id).authorship, authorship, id);
  }
});
