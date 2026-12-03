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
    hao2026openeva: undefined,
  };
  for (const [id, authorship] of Object.entries(expected)) {
    assert.equal(publications.find(p => p.id === id).authorship, authorship, id);
  }
});

test('pinned publications come first while the rest stay newest-first', () => {
  const publications = parser.parseBibTeX(`
    @misc{old, title = {Old}, year = {2025}}
    @misc{november, title = {November}, year = {2026}, month = {nov}}
    @misc{pinned, title = {Pinned}, year = {2024}, pinned = {true}}
    @misc{december, title = {December}, year = {2026}, month = {dec}}
  `);
  assert.deepEqual(Array.from(publications, p => p.id), ['pinned', 'december', 'november', 'old']);
  assert(!publications[0].bibtex.includes('pinned ='));
});

test('OpenEVA is a December preprint immediately after ALIVE', () => {
  const publications = parser.parseBibTeX(readFileSync(new URL('../content/publications.bib', import.meta.url), 'utf8'));
  assert.equal(publications[0].id, 'zou2026alive');
  const paper = publications[1];
  assert.equal(paper.id, 'hao2026openeva');
  assert.equal(paper.type, 'preprint');
  assert.equal(paper.month, '12');
  assert.equal(paper.authors.length, 7);
  assert.equal(paper.authors[2].name, 'Rong Zou');
  assert.equal(paper.authors[2].isHighlighted, true);
  assert.equal(paper.authorship, undefined);
  assert.equal(paper.selected, false);
  assert.equal(paper.url, 'https://arxiv.org/abs/2612.00784');
  assert.equal(paper.pdfUrl, 'https://arxiv.org/pdf/2612.00784');
  assert.equal(paper.preview, 'openeva_qualitative.png');
});
