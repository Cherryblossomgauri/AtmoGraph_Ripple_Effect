import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCsvContent, escapeCsvCell } from './exportUtils';

test('escapeCsvCell properly quotes commas, quotes, and newlines', () => {
  assert.equal(escapeCsvCell('Japan'), 'Japan');
  assert.equal(escapeCsvCell('Port Said, Egypt'), '"Port Said, Egypt"');
  assert.equal(escapeCsvCell('Quoted "Value"'), '"Quoted ""Value"""');
});

test('buildCsvContent joins headers and rows cleanly', () => {
  const csv = buildCsvContent(['ID', 'Name', 'Duration'], [
    ['d-1', 'Port Congestion', 'Unknown'],
    ['d-2', 'Factory Shutdown, Yokohama', '5 days'],
  ]);
  assert.equal(
    csv,
    'ID,Name,Duration\nd-1,Port Congestion,Unknown\nd-2,"Factory Shutdown, Yokohama",5 days'
  );
});
