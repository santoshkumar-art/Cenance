import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  autoLayoutFlow,
  buildBezierEdgePath,
  buildFlowFromTasks,
  findSnapTarget,
  getFlowBounds,
  getPortPoint,
  NODE_DIMENSIONS,
  wheelDeltaToZoomFactor,
  zoomViewportAtPoint,
} from './flowMath.ts';
import type { ClockTask, FlowEdge, FlowNode } from '../types/planner.ts';

describe('flowMath geometry & auto-layout', () => {
  it('computes accurate port coordinates and cubic Bezier paths', () => {
    const a: FlowNode = {
      id: 'n1',
      dateKey: '2026-12-21',
      type: 'task',
      label: 'Design',
      subtitle: '',
      x: 100,
      y: 200,
      color: 'sky',
    };
    const b: FlowNode = {
      id: 'n2',
      dateKey: '2026-12-21',
      type: 'milestone',
      label: 'Launch',
      subtitle: '',
      x: 420,
      y: 200,
      color: 'rose',
    };

    const pOut = getPortPoint(a, 'right');
    const pIn = getPortPoint(b, 'left');
    assert.equal(pOut.x, 100 + NODE_DIMENSIONS.task.width);
    assert.equal(pOut.y, 200 + NODE_DIMENSIONS.task.height / 2);
    assert.equal(pIn.x, 420);

    const curve = buildBezierEdgePath(pOut, 'right', pIn, 'left');
    assert.ok(curve.path.startsWith('M '));
    assert.ok(curve.path.includes(' C '));
    assert.ok(curve.midX > pOut.x && curve.midX < pIn.x);
  });

  it('lays out branching DAG graphs strictly left-to-right', () => {
    const nodes: FlowNode[] = [
      { id: 's', dateKey: '2026-12-21', type: 'start', label: 'Start', subtitle: '', x: 0, y: 0, color: 'emerald' },
      { id: 'd', dateKey: '2026-12-21', type: 'decision', label: 'Ready?', subtitle: '', x: 0, y: 0, color: 'amber' },
      { id: 'a', dateKey: '2026-12-21', type: 'task', label: 'Ship', subtitle: '', x: 0, y: 0, color: 'indigo' },
      { id: 'b', dateKey: '2026-12-21', type: 'task', label: 'Fix Bugs', subtitle: '', x: 0, y: 0, color: 'rose' },
      { id: 'e', dateKey: '2026-12-21', type: 'milestone', label: 'Done', subtitle: '', x: 0, y: 0, color: 'teal' },
    ];
    const edges: FlowEdge[] = [
      { id: 'e1', dateKey: '2026-12-21', source: 's', target: 'd', sourcePort: 'right', targetPort: 'left', label: '', style: 'solid' },
      { id: 'e2', dateKey: '2026-12-21', source: 'd', target: 'a', sourcePort: 'right', targetPort: 'left', label: 'yes', style: 'solid' },
      { id: 'e3', dateKey: '2026-12-21', source: 'd', target: 'b', sourcePort: 'bottom', targetPort: 'left', label: 'no', style: 'dashed' },
      { id: 'e4', dateKey: '2026-12-21', source: 'a', target: 'e', sourcePort: 'right', targetPort: 'left', label: '', style: 'solid' },
      { id: 'e5', dateKey: '2026-12-21', source: 'b', target: 'e', sourcePort: 'right', targetPort: 'left', label: '', style: 'solid' },
    ];

    const laid = autoLayoutFlow(nodes, edges);
    const byId = new Map(laid.map((n) => [n.id, n]));
    assert.ok(byId.get('s')!.x < byId.get('d')!.x);
    assert.ok(byId.get('d')!.x < byId.get('a')!.x);
    assert.equal(byId.get('a')!.x, byId.get('b')!.x);
    assert.ok(byId.get('a')!.y !== byId.get('b')!.y);
    assert.ok(byId.get('a')!.x < byId.get('e')!.x);

    const bounds = getFlowBounds(laid);
    assert.ok(bounds.width > 500);
    assert.ok(bounds.height > 150);
  });

  it('builds chronological flowchart nodes and edges directly from Clock tasks', () => {
    const tasks: ClockTask[] = [
      {
        id: 't2',
        title: 'Lunch',
        dateKey: '2026-12-21',
        startMinutes: 750,
        durationMinutes: 60,
        color: 'emerald',
        priority: 'low',
        category: 'Break',
        completed: false,
        notes: '',
      },
      {
        id: 't1',
        title: 'Morning Sprint',
        dateKey: '2026-12-21',
        startMinutes: 540,
        durationMinutes: 90,
        color: 'indigo',
        priority: 'high',
        category: 'Deep Work',
        completed: false,
        notes: '',
      },
    ];

    const flow = buildFlowFromTasks('2026-12-21', tasks, '24h');
    assert.equal(flow.nodes.length, 3); // Start + 2 tasks
    assert.equal(flow.edges.length, 2);
    assert.equal(flow.nodes[1].label, 'Morning Sprint');
    assert.equal(flow.nodes[2].label, 'Lunch');
    assert.ok(flow.nodes[0].x < flow.nodes[1].x);
    assert.ok(flow.nodes[1].x < flow.nodes[2].x);
  });

  it('snaps dragged arrows magnetically to nearby task ports and returns null in open canvas', () => {
    const nodes: FlowNode[] = [
      { id: 'src', dateKey: '2026-12-21', type: 'task', label: 'A', subtitle: '', x: 0, y: 100, color: 'sky' },
      { id: 'tgt', dateKey: '2026-12-21', type: 'task', label: 'B', subtitle: '', x: 400, y: 100, color: 'teal' },
    ];
    // Near the left edge of B (within 76px magnetic snap zone)
    const snap = findSnapTarget({ x: 355, y: 162 }, nodes, 'src', 76);
    assert.ok(snap);
    assert.equal(snap!.nodeId, 'tgt');
    assert.equal(snap!.port, 'left');
    // Pulled far into open space (should unlink -> null)
    const miss = findSnapTarget({ x: 300, y: 420 }, nodes, 'src', 76);
    assert.equal(miss, null);
  });

  it('keeps the exact hovered world point pinned during cursor-anchored zoom', () => {
    const start = { panX: 120, panY: 80, zoom: 0.8 };
    const anchorX = 480;
    const anchorY = 310;
    const worldBeforeX = (anchorX - start.panX) / start.zoom;
    const worldBeforeY = (anchorY - start.panY) / start.zoom;

    const zoomedIn = zoomViewportAtPoint(start, anchorX, anchorY, start.zoom * wheelDeltaToZoomFactor(-100));
    assert.ok(zoomedIn.zoom > start.zoom);
    const worldAfterInX = (anchorX - zoomedIn.panX) / zoomedIn.zoom;
    const worldAfterInY = (anchorY - zoomedIn.panY) / zoomedIn.zoom;
    assert.ok(Math.abs(worldAfterInX - worldBeforeX) < 0.001);
    assert.ok(Math.abs(worldAfterInY - worldBeforeY) < 0.001);

    const zoomedOut = zoomViewportAtPoint(zoomedIn, anchorX, anchorY, zoomedIn.zoom * wheelDeltaToZoomFactor(100));
    assert.ok(zoomedOut.zoom < zoomedIn.zoom);
    const worldAfterOutX = (anchorX - zoomedOut.panX) / zoomedOut.zoom;
    const worldAfterOutY = (anchorY - zoomedOut.panY) / zoomedOut.zoom;
    assert.ok(Math.abs(worldAfterOutX - worldBeforeX) < 0.001);
    assert.ok(Math.abs(worldAfterOutY - worldBeforeY) < 0.001);
  });
});
