import { Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  MAX_TASK_NOTES,
  MAX_TASK_TITLE,
  TASK_CATEGORIES,
  formatDuration,
  minutesToTimeString,
  timeStringToMinutes,
  validateTaskDraft,
} from '../lib/clockMath';
import { ACCENT_COLORS, COLOR_ORDER } from '../lib/palette';
import type { AccentColor, ClockTask, TaskDraft, TaskPriority } from '../types/planner';

interface TaskModalProps {
  open: boolean;
  dateKey: string;
  initialStartMinutes?: number | null;
  editingTask: ClockTask | null;
  onClose: () => void;
  onSave: (draft: TaskDraft, existingId?: string) => void;
  onDelete?: (taskId: string) => void;
}

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120, 180];

export function TaskModal({
  open,
  dateKey,
  initialStartMinutes,
  editingTask,
  onClose,
  onSave,
  onDelete,
}: TaskModalProps) {
  const [title, setTitle] = useState('');
  const [taskDate, setTaskDate] = useState(dateKey);
  const [startTime, setStartTime] = useState('09:00');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [color, setColor] = useState<AccentColor>('sky');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [category, setCategory] = useState('Deep Work');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setTaskDate(editingTask.dateKey);
      setStartTime(minutesToTimeString(editingTask.startMinutes));
      setDurationMinutes(editingTask.durationMinutes);
      setColor(editingTask.color);
      setPriority(editingTask.priority);
      setCategory(editingTask.category);
      setNotes(editingTask.notes);
    } else {
      setTitle('');
      setTaskDate(dateKey);
      setStartTime(minutesToTimeString(initialStartMinutes ?? 9 * 60));
      setDurationMinutes(60);
      setColor('sky');
      setPriority('medium');
      setCategory('Deep Work');
      setNotes('');
    }
    setError(null);
  }, [open, editingTask, dateKey, initialStartMinutes]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const draft: TaskDraft = {
      title: title.trim(),
      dateKey: taskDate,
      startMinutes: timeStringToMinutes(startTime),
      durationMinutes: Number(durationMinutes),
      color,
      priority,
      category: category.trim() || 'Personal',
      notes: notes.trim(),
    };
    const validationError = validateTaskDraft(draft);
    if (validationError) {
      setError(validationError);
      return;
    }
    onSave(draft, editingTask?.id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-[#201E1B] border border-slate-200 dark:border-[#38332C] rounded-xl shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#38332C]">
          <h2 id="task-modal-title" className="text-base font-semibold text-slate-900 dark:text-[#F4EFE6]">
            {editingTask ? 'Edit Scheduled Task' : 'New Clock Task'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-[#F4EFE6] hover:bg-slate-100 dark:hover:bg-[#21262D]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error ? (
            <div className="px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label htmlFor="task-title" className="text-xs font-medium text-slate-700 dark:text-[#C9D1D9]">
              Task title
            </label>
            <input
              id="task-title"
              type="text"
              maxLength={MAX_TASK_TITLE}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Deep Work Sprint"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-[#38332C] bg-white dark:bg-[#171614] text-slate-900 dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="task-date" className="text-xs font-medium text-slate-700 dark:text-[#C9D1D9]">
                Date
              </label>
              <input
                id="task-date"
                type="date"
                value={taskDate}
                onChange={(e) => setTaskDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-[#38332C] bg-white dark:bg-[#171614] text-slate-900 dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="task-start" className="text-xs font-medium text-slate-700 dark:text-[#C9D1D9]">
                Start time
              </label>
              <input
                id="task-start"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-[#38332C] bg-white dark:bg-[#171614] text-slate-900 dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="task-duration" className="text-xs font-medium text-slate-700 dark:text-[#C9D1D9]">
                Duration
              </label>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-[#8B949E]">
                {formatDuration(durationMinutes)}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DURATION_PRESETS.map((preset) => {
                const active = durationMinutes === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDurationMinutes(preset)}
                    className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-lg border transition-colors ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-[#F4EFE6] dark:text-[#171614] dark:border-[#F4EFE6]'
                        : 'bg-slate-50 dark:bg-[#171614] text-slate-600 dark:text-[#8B949E] border-slate-200 dark:border-[#38332C] hover:border-slate-300'
                    }`}
                  >
                    {formatDuration(preset)}
                  </button>
                );
              })}
            </div>
            <input
              id="task-duration"
              type="range"
              min={15}
              max={360}
              step={15}
              value={Math.min(360, durationMinutes)}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-full accent-emerald-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="task-category" className="text-xs font-medium text-slate-700 dark:text-[#C9D1D9]">
                Category
              </label>
              <select
                id="task-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-[#38332C] bg-white dark:bg-[#171614] text-slate-900 dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              >
                {TASK_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="task-priority" className="text-xs font-medium text-slate-700 dark:text-[#C9D1D9]">
                Priority
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-[#38332C] bg-white dark:bg-[#171614] text-slate-900 dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-[#C9D1D9]">
              Clock arc color
            </span>
            <div className="flex items-center gap-2.5">
              {COLOR_ORDER.map((c) => {
                const token = ACCENT_COLORS[c];
                const selected = color === c;
                return (
                  <button
                    key={c}
                    type="button"
                    aria-label={token.label}
                    onClick={() => setColor(c)}
                    className={`w-7 h-7 rounded-full transition-transform ${token.swatch} ${
                      selected
                        ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-[#F4EFE6] dark:ring-offset-[#201E1B] scale-105'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="task-notes" className="text-xs font-medium text-slate-700 dark:text-[#C9D1D9]">
              Notes
            </label>
            <textarea
              id="task-notes"
              rows={2}
              maxLength={MAX_TASK_NOTES}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional checklist or goal for this time block..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-[#38332C] bg-white dark:bg-[#171614] text-slate-900 dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-emerald-600/40 resize-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-200 dark:border-[#38332C]">
            {editingTask && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingTask.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-[#C9D1D9] hover:bg-slate-100 dark:hover:bg-[#21262D] rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 rounded-lg transition-colors"
              >
                {editingTask ? 'Save Changes' : 'Add to Clock'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
