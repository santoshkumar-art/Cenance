import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ClockTask } from '../types/planner';
import { buildMonthGrid, evaluateDayWorkload } from './calendarMath';

function makeTask(id: string, dateKey: string, startMinutes: number, durationMinutes: number, priority: ClockTask['priority'] = 'medium'): ClockTask {
  return {
    id,
    title: `Task ${id}`,
    dateKey,
    startMinutes,
    durationMinutes,
    color: 'sky',
    priority,
    category: 'Deep Work',
    completed: false,
    notes: '',
  };
}

describe('calendarMath month grid & toughness index', () => {
  it('builds a 42-cell Sunday-to-Saturday grid for January 2027', () => {
    const cells = buildMonthGrid(2027, 0); // January 2027 starts on Friday (index 5)
    assert.equal(cells.length, 42);
    assert.equal(cells[5].dateKey, '2027-01-01');
    assert.equal(cells[5].inCurrentMonth, true);
    assert.equal(cells[6].dateKey, '2027-01-02');
    assert.equal(cells[6].dayNumber, 2);
    assert.equal(cells[0].inCurrentMonth, false);
    assert.equal(cells[35].dateKey, '2027-01-31');
  });

  it('classifies empty days as open and light days as emerald', () => {
    assert.equal(evaluateDayWorkload('2027-01-05', []).level, 'open');
    const light = evaluateDayWorkload('2027-01-05', [makeTask('a', '2027-01-05', 540, 60)]);
    assert.equal(light.level, 'light');
    assert.match(light.style.dateTextClass, /emerald/);
  });

  it('classifies packed days like Jan 2 with 6+ tasks as packed with red date color', () => {
    const tasks = [
      makeTask('1', '2027-01-02', 480, 60, 'high'),
      makeTask('2', '2027-01-02', 555, 90, 'high'),
      makeTask('3', '2027-01-02', 660, 60),
      makeTask('4', '2027-01-02', 750, 60),
      makeTask('5', '2027-01-02', 840, 90, 'high'),
      makeTask('6', '2027-01-02', 960, 60),
    ];
    const packed = evaluateDayWorkload('2027-01-02', tasks);
    assert.equal(packed.level, 'packed');
    assert.match(packed.style.dateTextClass, /red/);
    assert.ok(packed.score >= 85);
  });
});
