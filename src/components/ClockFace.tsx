import { AlertTriangle, Check, Clock, Plus } from 'lucide-react';
import React, { useMemo, useRef, useState } from 'react';
import {
  describeArcPath,
  describeRingSegmentPath,
  formatClockTime,
  formatDuration,
  formatTimeRange,
  minutesToClockAngle,
  pointToClockMinutes,
  polarToCartesian,
} from '../lib/clockMath';
import { ACCENT_COLORS } from '../lib/palette';
import type { AmPm, ClockMode, ClockTask } from '../types/planner';

interface ClockFaceProps {
  tasks: ClockTask[];
  conflictIds: Set<string>;
  selectedTaskId: string | null;
  clockMode: ClockMode;
  amPm: AmPm;
  nowMinutes: number;
  isToday: boolean;
  isDark: boolean;
  dateLabel: string;
  onSelectTask: (taskId: string | null) => void;
  onToggleComplete: (taskId: string) => void;
  onRescheduleTask: (taskId: string, nextStartMinutes: number) => void;
  onQuickAddAt: (startMinutes: number) => void;
}

const SIZE = 560;
const CX = SIZE / 2;
const CY = SIZE / 2;
const OUTER_RING = 228;
const INNER_RING = 160;
const LABEL_RADIUS = 256;
const TICK_OUTER = 154;
const TICK_MAJOR_INNER = 140;
const TICK_MINOR_INNER = 147;
const HUB_RADIUS = 104;
const PROGRESS_RING_RADIUS = 119;

function getTaskDisplayAngles(
  task: ClockTask,
  clockMode: ClockMode,
  amPm: AmPm,
): { startAngle: number; endAngle: number; visible: boolean } {
  if (clockMode === '24h') {
    const startAngle = minutesToClockAngle(task.startMinutes, '24h');
    const sweep = Math.min(355, (task.durationMinutes / 1440) * 360);
    return { startAngle, endAngle: startAngle + sweep, visible: true };
  }

  const windowStart = amPm === 'am' ? 0 : 720;
  const windowEnd = windowStart + 720;
  const taskStart = task.startMinutes;
  const taskEnd = Math.min(1440, task.startMinutes + task.durationMinutes);
  const clippedStart = Math.max(windowStart, taskStart);
  const clippedEnd = Math.min(windowEnd, taskEnd);
  if (clippedEnd <= clippedStart) {
    return { startAngle: 0, endAngle: 0, visible: false };
  }
  const startAngle = ((clippedStart - windowStart) / 720) * 360;
  const sweep = Math.min(355, ((clippedEnd - clippedStart) / 720) * 360);
  return { startAngle, endAngle: startAngle + sweep, visible: true };
}

export function ClockFace({
  tasks,
  conflictIds,
  selectedTaskId,
  clockMode,
  amPm,
  nowMinutes,
  isToday,
  isDark,
  dateLabel,
  onSelectTask,
  onToggleComplete,
  onRescheduleTask,
  onQuickAddAt,
}: ClockFaceProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredTaskId, setHoveredTaskId] = useState<string | null>(null);
  const [hoveredSlotMinutes, setHoveredSlotMinutes] = useState<number | null>(null);
  const [dragging, setDragging] = useState<{
    taskId: string;
    offsetMinutes: number;
    previewStartMinutes: number;
  } | null>(null);

  const hourMarks = useMemo(() => {
    const count = clockMode === '24h' ? 24 : 12;
    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * 360;
      const tickStart = polarToCartesian(CX, CY, TICK_OUTER, angle);
      const isMajor = i % 3 === 0;
      const tickEnd = polarToCartesian(
        CX,
        CY,
        isMajor ? TICK_MAJOR_INNER : TICK_MINOR_INNER,
        angle,
      );
      const labelPos = polarToCartesian(CX, CY, LABEL_RADIUS, angle);
      const text =
        clockMode === '24h'
          ? `${String(i).padStart(2, '0')}`
          : i === 0
            ? '12'
            : String(i);
      const minutes = clockMode === '24h' ? i * 60 : (amPm === 'pm' ? 720 : 0) + i * 60;
      return { i, angle, tickStart, tickEnd, labelPos, text, isMajor, minutes };
    });
  }, [clockMode, amPm]);

  const slotWedges = useMemo(() => {
    const count = clockMode === '24h' ? 24 : 12;
    const stepDeg = 360 / count;
    return Array.from({ length: count }, (_, i) => {
      const startAngle = i * stepDeg;
      const endAngle = startAngle + stepDeg;
      const minutes = clockMode === '24h' ? i * 60 : (amPm === 'pm' ? 720 : 0) + i * 60;
      return {
        i,
        minutes,
        path: describeRingSegmentPath(CX, CY, INNER_RING, OUTER_RING, startAngle, endAngle),
      };
    });
  }, [clockMode, amPm]);

  const visibleTasks = useMemo(() => {
    return tasks
      .map((task, idx) => {
        const displayTask =
          dragging && dragging.taskId === task.id
            ? { ...task, startMinutes: dragging.previewStartMinutes }
            : task;
        const angles = getTaskDisplayAngles(displayTask, clockMode, amPm);
        return { task: displayTask, number: idx + 1, ...angles };
      })
      .filter((item) => item.visible);
  }, [tasks, clockMode, amPm, dragging]);

  const activeTask = useMemo(() => {
    const focusId = dragging?.taskId ?? hoveredTaskId ?? selectedTaskId;
    if (!focusId) return null;
    const found = tasks.find((t) => t.id === focusId);
    if (!found) return null;
    if (dragging && dragging.taskId === found.id) {
      return { ...found, startMinutes: dragging.previewStartMinutes };
    }
    return found;
  }, [tasks, dragging, hoveredTaskId, selectedTaskId]);

  const completedCount = tasks.filter((t) => t.completed).length;
  const completionRatio = tasks.length > 0 ? completedCount / tasks.length : 0;
  const progressEndAngle = completionRatio >= 1 ? 359.5 : completionRatio * 360;

  const nowVisible =
    isToday && (clockMode === '24h' || (amPm === 'am' ? nowMinutes < 720 : nowMinutes >= 720));
  const nowAngle = minutesToClockAngle(nowMinutes, clockMode);
  const nowTip = polarToCartesian(CX, CY, OUTER_RING + 6, nowAngle);
  const nowBase = polarToCartesian(CX, CY, HUB_RADIUS + 18, nowAngle);

  const clientToSvgPoint = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * SIZE,
      y: ((clientY - rect.top) / rect.height) * SIZE,
    };
  };

  const handleTaskPointerDown = (e: React.PointerEvent, task: ClockTask) => {
    e.stopPropagation();
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    if (!pt) return;
    const pointerMinutes = pointToClockMinutes(CX, CY, pt.x, pt.y, clockMode, amPm, 15);
    const offsetMinutes = pointerMinutes - task.startMinutes;
    setDragging({
      taskId: task.id,
      offsetMinutes,
      previewStartMinutes: task.startMinutes,
    });
    onSelectTask(task.id);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  const handleSvgPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    if (!pt) return;
    const pointerMinutes = pointToClockMinutes(CX, CY, pt.x, pt.y, clockMode, amPm, 15);
    const rawStart = pointerMinutes - dragging.offsetMinutes;
    const normalized = (((Math.round(rawStart / 15) * 15) % 1440) + 1440) % 1440;
    if (normalized !== dragging.previewStartMinutes) {
      setDragging({ ...dragging, previewStartMinutes: normalized });
    }
  };

  const handleSvgPointerUp = () => {
    if (!dragging) return;
    const original = tasks.find((t) => t.id === dragging.taskId);
    if (original && original.startMinutes !== dragging.previewStartMinutes) {
      onRescheduleTask(dragging.taskId, dragging.previewStartMinutes);
    }
    setDragging(null);
  };

  return (
    <div className="relative flex flex-col items-center flex-1 justify-between gap-4 min-h-0">
      {/* Large, High-Contrast Interactive Clock Dial */}
      <div className="relative w-full max-w-[496px] aspect-square select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="w-full h-full touch-none drop-shadow-[0_12px_32px_rgba(28,25,23,0.12)] dark:drop-shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
          role="img"
          aria-label={`${clockMode === '24h' ? '24-hour' : `12-hour ${amPm.toUpperCase()}`} interactive task clock for ${dateLabel}`}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerCancel={() => setDragging(null)}
        >
          {/* Outer bezel & warm dial face */}
          <circle
            cx={CX}
            cy={CY}
            r={OUTER_RING + 44}
            className="fill-[#FFFDF9] dark:fill-[#201E1B]"
          />
          <circle
            cx={CX}
            cy={CY}
            r={OUTER_RING + 43}
            fill="none"
            className="stroke-stone-900/25 dark:stroke-stone-500/80"
            strokeWidth={2.5}
          />
          <circle
            cx={CX}
            cy={CY}
            r={OUTER_RING + 3}
            fill="none"
            className="stroke-stone-400/70 dark:stroke-stone-600"
            strokeWidth={1.25}
          />

          {/* Bold ring track band */}
          <circle
            cx={CX}
            cy={CY}
            r={(OUTER_RING + INNER_RING) / 2}
            fill="none"
            className="stroke-[#EFE9DF] dark:stroke-[#161513]"
            strokeWidth={OUTER_RING - INNER_RING}
          />
          <circle
            cx={CX}
            cy={CY}
            r={INNER_RING}
            fill="none"
            className="stroke-stone-400/60 dark:stroke-stone-600"
            strokeWidth={1.25}
          />

          {/* Day-phase tint arcs in 24h mode */}
          {clockMode === '24h' ? (
            <>
              <path
                d={describeArcPath(CX, CY, INNER_RING - 22, 90, 180)}
                fill="none"
                stroke={isDark ? '#0EA5E9' : '#38BDF8'}
                strokeOpacity={isDark ? 0.35 : 0.45}
                strokeWidth={5}
                strokeLinecap="round"
              />
              <path
                d={describeArcPath(CX, CY, INNER_RING - 22, 180, 270)}
                fill="none"
                stroke={isDark ? '#F59E0B' : '#F59E0B'}
                strokeOpacity={isDark ? 0.35 : 0.45}
                strokeWidth={5}
                strokeLinecap="round"
              />
              <path
                d={describeArcPath(CX, CY, INNER_RING - 22, 270, 345)}
                fill="none"
                stroke={isDark ? '#818CF8' : '#6366F1'}
                strokeOpacity={isDark ? 0.35 : 0.4}
                strokeWidth={5}
                strokeLinecap="round"
              />
            </>
          ) : null}

          {/* Interactive empty hour wedges for quick-add */}
          {slotWedges.map((wedge) => {
            const isHovered = hoveredSlotMinutes === wedge.minutes && !dragging;
            return (
              <path
                key={wedge.i}
                d={wedge.path}
                fill={
                  isHovered
                    ? isDark
                      ? 'rgba(45, 212, 191, 0.20)'
                      : 'rgba(13, 148, 136, 0.14)'
                    : 'transparent'
                }
                stroke={isDark ? 'rgba(120, 113, 108, 0.32)' : 'rgba(120, 113, 108, 0.28)'}
                strokeWidth={1}
                className="cursor-pointer transition-colors duration-100"
                onMouseEnter={() => setHoveredSlotMinutes(wedge.minutes)}
                onMouseLeave={() => setHoveredSlotMinutes(null)}
                onClick={() => onQuickAddAt(wedge.minutes)}
              >
                <title>Click to add a task at {formatClockTime(wedge.minutes, clockMode)}</title>
              </path>
            );
          })}

          {/* Crisp, High-Visibility Hour Ticks and Numerals */}
          {hourMarks.map((mark) => (
            <g key={mark.i}>
              <line
                x1={mark.tickStart.x}
                y1={mark.tickStart.y}
                x2={mark.tickEnd.x}
                y2={mark.tickEnd.y}
                className={
                  mark.isMajor
                    ? 'stroke-stone-800 dark:stroke-[#F4EFE6]'
                    : 'stroke-stone-400 dark:stroke-stone-500'
                }
                strokeWidth={mark.isMajor ? 2.5 : 1.25}
                strokeLinecap="round"
              />
              <text
                x={mark.labelPos.x}
                y={mark.labelPos.y}
                textAnchor="middle"
                dominantBaseline="central"
                className={`font-mono tabular-nums cursor-pointer transition-colors ${
                  mark.isMajor
                    ? 'text-[14px] font-bold fill-stone-900 dark:fill-[#F4EFE6]'
                    : 'text-[11px] font-semibold fill-stone-500 dark:fill-stone-400 hover:fill-stone-900 dark:hover:fill-[#F4EFE6]'
                }`}
                onClick={() => onQuickAddAt(mark.minutes)}
              >
                {mark.text}
              </text>
            </g>
          ))}

          {/* Completion progress ring */}
          <circle
            cx={CX}
            cy={CY}
            r={PROGRESS_RING_RADIUS}
            fill="none"
            className="stroke-stone-200 dark:stroke-stone-700"
            strokeWidth={6}
          />
          {completionRatio > 0 ? (
            <path
              d={describeArcPath(CX, CY, PROGRESS_RING_RADIUS, 0, progressEndAngle)}
              fill="none"
              stroke={isDark ? '#34D399' : '#059669'}
              strokeWidth={6}
              strokeLinecap="round"
            />
          ) : null}

          {/* Bold, Numbered Scheduled Task Arcs */}
          {visibleTasks.map(({ task, number, startAngle, endAngle }) => {
            const palette = ACCENT_COLORS[task.color] ?? ACCENT_COLORS.sky;
            const isSelected = selectedTaskId === task.id;
            const isHovered = hoveredTaskId === task.id;
            const isDraggingThis = dragging?.taskId === task.id;
            const hasConflict = conflictIds.has(task.id);
            const inner = isSelected || isDraggingThis ? INNER_RING - 4 : INNER_RING + 3;
            const outer = isSelected || isDraggingThis ? OUTER_RING + 4 : OUTER_RING - 3;
            const path = describeRingSegmentPath(CX, CY, inner, outer, startAngle, endAngle);
            const midAngle = (startAngle + endAngle) / 2;
            const badgePoint = polarToCartesian(CX, CY, (inner + outer) / 2, midAngle);
            const conflictPoint = polarToCartesian(CX, CY, outer + 2, startAngle + 4);

            return (
              <g
                key={task.id}
                className={`${isDraggingThis ? 'cursor-grabbing' : 'cursor-grab'} transition-opacity duration-150`}
                opacity={task.completed ? 0.65 : 1}
                onMouseEnter={() => setHoveredTaskId(task.id)}
                onMouseLeave={() => setHoveredTaskId(null)}
                onPointerDown={(e) => handleTaskPointerDown(e, task)}
              >
                <path
                  d={path}
                  fill={palette.chart}
                  fillOpacity={isDraggingThis ? 1 : isSelected || isHovered ? 0.98 : 0.9}
                  stroke={
                    hasConflict
                      ? '#D97706'
                      : isSelected || isDraggingThis
                        ? isDark
                          ? '#FDE68A'
                          : '#1C1917'
                        : isDark
                          ? '#161513'
                          : '#FFFDF9'
                  }
                  strokeWidth={hasConflict ? 3 : isSelected || isDraggingThis ? 3 : 2}
                  strokeDasharray={hasConflict ? '6 3' : undefined}
                />

                {/* Crisp Upright Number Badge directly on every task block (never clips!) */}
                <circle
                  cx={badgePoint.x}
                  cy={badgePoint.y}
                  r={isSelected || isHovered ? 13 : 11.5}
                  fill="#FFFDF9"
                  fillOpacity={0.96}
                  stroke={palette.chart}
                  strokeWidth={2}
                  className="pointer-events-none transition-all"
                />
                <text
                  x={badgePoint.x}
                  y={badgePoint.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="pointer-events-none font-mono text-[11px] font-bold fill-stone-900"
                >
                  {number}
                </text>

                {hasConflict ? (
                  <g transform={`translate(${conflictPoint.x - 8}, ${conflictPoint.y - 8})`}>
                    <circle cx={8} cy={8} r={8} fill="#D97706" />
                    <text
                      x={8}
                      y={8.5}
                      textAnchor="middle"
                      dominantBaseline="central"
                      className="text-[10px] font-bold fill-white pointer-events-none"
                    >
                      !
                    </text>
                  </g>
                ) : null}
              </g>
            );
          })}

          {/* Live current-time hand */}
          {nowVisible ? (
            <g className="pointer-events-none">
              <line
                x1={nowBase.x}
                y1={nowBase.y}
                x2={nowTip.x}
                y2={nowTip.y}
                stroke={isDark ? '#FB7185' : '#E11D48'}
                strokeWidth={3}
                strokeLinecap="round"
              />
              <circle
                cx={nowTip.x}
                cy={nowTip.y}
                r={5}
                fill={isDark ? '#FB7185' : '#E11D48'}
              />
            </g>
          ) : null}

          {/* Central hub surface */}
          <circle
            cx={CX}
            cy={CY}
            r={HUB_RADIUS}
            className="fill-[#FAF7F2] dark:fill-[#171614] stroke-stone-300 dark:stroke-stone-600"
            strokeWidth={1.5}
          />
        </svg>

        {/* Central Hub Overlay (crisp wrapping HTML typography) */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-[34%] text-center space-y-1 px-2">
            {activeTask ? (
              <>
                <p className="font-display text-sm sm:text-base font-semibold text-stone-900 dark:text-[#F4EFE6] line-clamp-2 leading-tight">
                  {activeTask.title}
                </p>
                <p className="text-xs sm:text-sm font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {formatTimeRange(activeTask.startMinutes, activeTask.durationMinutes, clockMode)}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-stone-600 dark:text-stone-400">
                  {dragging
                    ? 'Release to move'
                    : `${formatDuration(activeTask.durationMinutes)} · ${activeTask.priority}`}
                </p>
              </>
            ) : hoveredSlotMinutes !== null ? (
              <>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  Quick add
                </p>
                <p className="text-xl sm:text-2xl font-mono font-bold tabular-nums text-teal-700 dark:text-teal-300">
                  {formatClockTime(hoveredSlotMinutes, clockMode)}
                </p>
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-600 dark:text-stone-300">
                  <Plus className="w-3.5 h-3.5" /> Click slot
                </p>
              </>
            ) : (
              <>
                <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  {isToday ? 'Now' : dateLabel}
                </p>
                <p className="text-2xl sm:text-3xl font-mono font-bold tabular-nums text-stone-900 dark:text-[#F4EFE6] leading-none">
                  {isToday ? formatClockTime(nowMinutes, clockMode) : `${completedCount}/${tasks.length}`}
                </p>
                <p className="text-xs font-mono tabular-nums text-stone-600 dark:text-stone-400">
                  {tasks.length === 0 ? 'No blocks yet' : `${completedCount}/${tasks.length} done`}
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Clear Numbered Task Key beneath the Dial so EVERY task name & time reads cleanly */}
      {visibleTasks.length > 0 ? (
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2">
          {visibleTasks.map(({ task, number }) => {
            const palette = ACCENT_COLORS[task.color] ?? ACCENT_COLORS.sky;
            const isActive = selectedTaskId === task.id || hoveredTaskId === task.id;
            return (
              <button
                key={`key-${task.id}`}
                type="button"
                onMouseEnter={() => setHoveredTaskId(task.id)}
                onMouseLeave={() => setHoveredTaskId(null)}
                onClick={() => onSelectTask(task.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all ${
                  isActive
                    ? 'border-stone-900 dark:border-amber-300 bg-white dark:bg-[#24221F] shadow-sm'
                    : 'border-stone-900/12 dark:border-stone-700 bg-stone-50/70 dark:bg-[#171614]/80 hover:border-stone-400'
                }`}
              >
                <span
                  className="w-6 h-6 rounded-full text-white font-mono text-xs font-bold flex items-center justify-center shrink-0"
                  style={{ backgroundColor: palette.chart }}
                >
                  {number}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-xs font-semibold text-stone-900 dark:text-[#F4EFE6] truncate ${
                      task.completed ? 'line-through opacity-55' : ''
                    }`}
                  >
                    {task.title}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-stone-600 dark:text-stone-400">
                    {formatTimeRange(task.startMinutes, task.durationMinutes, clockMode)}
                  </p>
                </div>
                {task.completed ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Selected task quick-action bar */}
      <div className="w-full min-h-[40px] flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-stone-100/80 dark:bg-[#171614] border border-stone-900/12 dark:border-[#38332C] text-xs">
        {activeTask ? (
          <>
            <div className="min-w-0 flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="font-semibold text-stone-900 dark:text-[#F4EFE6] truncate">
                {activeTask.title}
              </span>
              <span className="hidden sm:inline font-mono text-stone-600 dark:text-stone-400 shrink-0">
                · {formatTimeRange(activeTask.startMinutes, activeTask.durationMinutes, clockMode)}
              </span>
              {conflictIds.has(activeTask.id) ? (
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Overlap
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => onToggleComplete(activeTask.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-300 dark:border-stone-600 bg-white dark:bg-[#201E1B] font-semibold text-stone-800 dark:text-[#F4EFE6] hover:border-emerald-500 transition-colors shrink-0"
            >
              <Check className="w-3 h-3" />
              {activeTask.completed ? 'Undo' : 'Mark Done'}
            </button>
          </>
        ) : (
          <p className="text-stone-600 dark:text-stone-400">
            Hover or click any numbered block on the dial — drag around the ring to reschedule.
          </p>
        )}
      </div>
    </div>
  );
}
