'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isExcludedName } = require('../src/requestTiming');

test('Sprint buckets are not requests, converted to a project or not', () => {
  assert.equal(isExcludedName('Sprint | 7th - 11th Sep'), true);
  assert.equal(isExcludedName('[Converted to project] Sprint | 14th - 18th Dec'), true);
  assert.equal(isExcludedName('[Converted to project]   sprint|21st - 24th Dec'), true);
  assert.equal(isExcludedName('XCF-123 | Sprint | 30th - 4th Dec'), true);
});

test('Studio BAU sprint hours buckets are excluded, with a hyphen or an en dash', () => {
  assert.equal(isExcludedName('Studio BAU - Sprints and project management'), true);
  assert.equal(isExcludedName('[Converted to project] Studio BAU – Sprints and project management'), true);
});

test('a real request that only mentions sprints is kept', () => {
  assert.equal(isExcludedName('XCF-20001 | Sprint review deck for the Q3 offsite'), false);
  assert.equal(isExcludedName('[Converted to project] XCF-20001 | Meta | Static'), false);
  assert.equal(isExcludedName(''), false);
  assert.equal(isExcludedName(null), false);
});
