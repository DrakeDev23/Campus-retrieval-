import { describe, expect, it } from 'vitest';
import { editableLostItem, emptyLostItem, localToday, lostItemChanges, validateLostItem } from './lostItemForm';

const valid = () => ({
  ...emptyLostItem(),
  title: 'Navy backpack',
  category: 'bags',
  description: 'Navy backpack with a red zipper pull.',
  last_known_location: 'University Library',
});

describe('validateLostItem', () => {
  it('accepts a complete report and treats identifying details as optional', () => {
    expect(validateLostItem(valid())).toEqual({});
  });

  it('requires title, category, description, location and date', () => {
    const errors = validateLostItem({ ...emptyLostItem(), date_lost: '' });
    expect(Object.keys(errors).sort()).toEqual(['category', 'date_lost', 'description', 'last_known_location', 'title']);
  });

  it('rejects whitespace-only text', () => {
    const errors = validateLostItem({ ...valid(), title: '   ', description: '\n ' });
    expect(errors.title).toBeTruthy();
    expect(errors.description).toBeTruthy();
  });

  it('enforces the same length limits as the API', () => {
    const errors = validateLostItem({
      ...valid(),
      title: 'x'.repeat(256),
      description: 'x'.repeat(5001),
      last_known_location: 'x'.repeat(501),
      identifying_details: 'x'.repeat(2001),
    });
    expect(Object.keys(errors).sort()).toEqual(['description', 'identifying_details', 'last_known_location', 'title']);
  });

  it('rejects a date in the future', () => {
    const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    expect(validateLostItem({ ...valid(), date_lost: tomorrow }).date_lost).toBeTruthy();
    expect(validateLostItem({ ...valid(), date_lost: localToday() }).date_lost).toBeUndefined();
  });
});

describe('lostItemChanges', () => {
  const report = { title: 'Bag', category: 'bags', description: 'd', last_known_location: 'Library', date_lost: '2026-01-01', identifying_details: 'fox' };

  it('sends only what changed, trimmed', () => {
    const values = { ...editableLostItem(report), title: '  Blue bag  ' };
    expect(lostItemChanges(editableLostItem(report), values)).toEqual({ title: 'Blue bag' });
  });

  it('sends null when identifying details are cleared', () => {
    const values = { ...editableLostItem(report), identifying_details: '  ' };
    expect(lostItemChanges(editableLostItem(report), values)).toEqual({ identifying_details: null });
  });

  it('sends nothing when nothing changed', () => {
    expect(lostItemChanges(editableLostItem(report), editableLostItem(report))).toEqual({});
  });
});
