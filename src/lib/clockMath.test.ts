import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyAssistantActions,
  computeDayScheduleSummary,
  DEFAULT_PLUGIN_CONFIG,
  detectTaskConflicts,
  findFreeSlots,
  formatMinutes12h,
  formatMinutes24h,
  formatTimeRange,
  minutesToClockAngle,
  pointToClockMinutes,
  sanitizeAssistantAction,
  validateTaskDraft,
} from './clockMath.ts';
import type { ClockTask } from '../types/planner.ts';

const SAMPLE_TASKS: ClockTask[] = [
  {
    id: 't1',
    title: 'Focus Block',
    dateKey: '2026-12-21',
    startMinutes: 540,
    durationMinutes: 90,
    color: 'indigo',
    priority: 'high',
    category: 'Deep Work',
    completed: true,
    notes: '',
  },
  {
    id: 't2',
    title: 'Sync Call',
    dateKey: '2026-12-21',
    startMinutes: 600,
    durationMinutes: 60,
    color: 'sky',
    priority: 'medium',
    category: 'Meetings',
    completed: false,
    notes: '',
  },
  {
    id: 't3',
    title: 'Afternoon Review',
    dateKey: '2026-12-21',
    startMinutes: 900,
    durationMinutes: 60,
    color: 'emerald',
    priority: 'low',
    category: 'Planning',
    completed: false,
    notes: '',
  },
];

describe('clockMath time formatting & dial geometry', () => {
  it('formats 24h and 12h clock times accurately', () => {
    assert.equal(formatMinutes24h(0), '00:00');
    assert.equal(formatMinutes24h(545), '09:05');
    assert.equal(formatMinutes12h(0), '12:00 AM');
    assert.equal(formatMinutes12h(720), '12:00 PM');
    assert.equal(formatMinutes12h(870), '2:30 PM');
    assert.equal(formatTimeRange(540, 90, '24h'), '09:00–10:30');
    assert.equal(formatTimeRange(840, 60, '12h'), '2:00 PM–3:00 PM');
  });

  it('maps minutes to clockwise clock angles cleanly', () => {
    assert.equal(minutesToClockAngle(0, '24h'), 0);
    assert.equal(minutesToClockAngle(360, '24h'), 90);
    assert.equal(minutesToClockAngle(720, '24h'), 180);
    assert.equal(minutesToClockAngle(1080, '24h'), 270);
    assert.equal(minutesToClockAngle(180, '12h'), 90);
    assert.equal(minutesToClockAngle(900, '12h'), 90);
  });

  it('converts pointer coordinates back to snapped clock minutes', () => {
    assert.equal(pointToClockMinutes(100, 100, 100, 20, '24h', 'am', 15), 0);
    assert.equal(pointToClockMinutes(100, 100, 100, 180, '24h', 'am', 15), 720);
    assert.equal(pointToClockMinutes(100, 100, 180, 100, '12h', 'pm', 15), 900);
  });
});

describe('clockMath conflicts, free slots & agent flow mapping', () => {
  it('detects overlapping tasks accurately', () => {
    const conflicts = detectTaskConflicts(SAMPLE_TASKS);
    assert.equal(conflicts.has('t1'), true);
    assert.equal(conflicts.has('t2'), true);
    assert.equal(conflicts.has('t3'), false);
    assert.equal(conflicts.size, 2);
  });

  it('finds merged open time slots inside a window', () => {
    const slots = findFreeSlots(SAMPLE_TASKS, 480, 1080, 30);
    assert.deepEqual(slots, [
      { startMinutes: 480, endMinutes: 540, durationMinutes: 60 },
      { startMinutes: 660, endMinutes: 900, durationMinutes: 240 },
      { startMinutes: 960, endMinutes: 1080, durationMinutes: 120 },
    ]);
  });

  it('computes day schedule summary metrics', () => {
    const summary = computeDayScheduleSummary(SAMPLE_TASKS, 720, false);
    assert.equal(summary.totalTasks, 3);
    assert.equal(summary.completedTasks, 1);
    assert.equal(summary.plannedMinutes, 210);
    assert.equal(summary.completedMinutes, 90);
    assert.equal(summary.conflictCount, 2);
    assert.ok(summary.freeMinutesRemaining > 0);
  });

  it('validates drafts and sanitizes untrusted AI actions', () => {
    assert.equal(
      validateTaskDraft({
        title: '',
        dateKey: '2026-12-21',
        startMinutes: 540,
        durationMinutes: 60,
        color: 'sky',
        priority: 'medium',
        category: 'Deep Work',
        notes: '',
      }),
      'Enter a task title.',
    );

    const clean = sanitizeAssistantAction(
      {
        type: 'create_task',
        tempKey: 'step_1',
        title: 'A'.repeat(120),
        startMinutes: 1500,
        durationMinutes: 9999,
        color: 'neon',
        priority: 'ultra',
      },
      '2026-12-21',
    );
    assert.ok(clean && clean.type === 'create_task');
    assert.equal(clean.title.length, 80);
    assert.equal(clean.startMinutes, 60);
    assert.equal(clean.durationMinutes, 720);
    assert.equal(clean.color, 'sky');
    assert.equal(clean.priority, 'medium');
    assert.equal(clean.tempKey, 'step_1');
  });

  it('maps newly created clock tasks and connects flowchart edges using tempKey in one turn', () => {
    const result = applyAssistantActions(
      [],
      [],
      [],
      [
        {
          type: 'create_task',
          tempKey: 's1',
          title: 'Write Spec',
          startMinutes: 540,
          durationMinutes: 60,
          color: 'indigo',
        },
        {
          type: 'create_task',
          tempKey: 's2',
          title: 'Build Prototype',
          startMinutes: 615,
          durationMinutes: 90,
          color: 'teal',
        },
        {
          type: 'connect_nodes',
          source: 's1',
          target: 's2',
          label: 'then',
        },
      ],
      '2026-12-21',
      DEFAULT_PLUGIN_CONFIG.tools,
      '24h',
    );
    assert.equal(result.nextTasks.length, 2);
    assert.equal(result.nextNodes.length, 2);
    assert.equal(result.nextEdges.length, 1);
    assert.equal(result.nextEdges[0].label, 'then');
    assert.ok(result.nextNodes[0].x < result.nextNodes[1].x);
    assert.equal(result.mutatedFlow, true);
  });

  it('respects disabled tool plugins when applying actions', () => {
    const result = applyAssistantActions(
      SAMPLE_TASKS,
      [],
      [],
      [
        { type: 'create_task', title: 'Evening Sync', startMinutes: 1140, durationMinutes: 30 },
        { type: 'create_flow_node', nodeType: 'decision', label: 'Ready?' },
        { type: 'delete_task', taskId: 't3' },
      ],
      '2026-12-21',
      { ...DEFAULT_PLUGIN_CONFIG.tools, schedule: false, flowchart: false, completeDelete: false },
      '24h',
    );
    assert.equal(result.nextTasks.length, SAMPLE_TASKS.length);
    assert.equal(result.nextNodes.length, 0);
  });
});
