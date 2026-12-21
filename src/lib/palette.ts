import type { AccentColor } from '../types/planner';

export interface ColorTokens {
  label: string;
  swatch: string;
  text: string;
  bar: string;
  gradient: string;
  softGradient: string;
  chart: string;
  chartEnd: string;
  softBg: string;
  border: string;
  checkBg: string;
  checkBorder: string;
}

export const ACCENT_COLORS: Record<AccentColor, ColorTokens> = {
  emerald: {
    label: 'Sage',
    swatch: 'bg-gradient-to-br from-emerald-500 to-teal-600',
    text: 'text-emerald-800 dark:text-emerald-300',
    bar: 'bg-gradient-to-b from-emerald-400 to-teal-600',
    gradient: 'bg-gradient-to-r from-emerald-500 to-teal-600',
    softGradient: 'bg-gradient-to-br from-emerald-50/90 via-teal-50/60 to-white dark:from-emerald-950/45 dark:via-teal-950/25 dark:to-[#22201D]',
    chart: '#0D9488',
    chartEnd: '#10B981',
    softBg: 'bg-emerald-50 dark:bg-emerald-950/40',
    border: 'border-emerald-300/90 dark:border-emerald-700/70',
    checkBg: 'bg-gradient-to-br from-emerald-500 to-teal-600 border-emerald-600',
    checkBorder: 'border-stone-300 hover:border-emerald-500 dark:border-stone-600 dark:hover:border-emerald-400',
  },
  teal: {
    label: 'Ocean',
    swatch: 'bg-gradient-to-br from-cyan-500 to-teal-600',
    text: 'text-teal-800 dark:text-teal-300',
    bar: 'bg-gradient-to-b from-cyan-400 to-teal-600',
    gradient: 'bg-gradient-to-r from-cyan-500 to-teal-600',
    softGradient: 'bg-gradient-to-br from-cyan-50/90 via-teal-50/60 to-white dark:from-cyan-950/45 dark:via-teal-950/25 dark:to-[#22201D]',
    chart: '#0891B2',
    chartEnd: '#14B8A6',
    softBg: 'bg-cyan-50 dark:bg-cyan-950/40',
    border: 'border-cyan-300/90 dark:border-cyan-700/70',
    checkBg: 'bg-gradient-to-br from-cyan-500 to-teal-600 border-teal-600',
    checkBorder: 'border-stone-300 hover:border-teal-500 dark:border-stone-600 dark:hover:border-teal-400',
  },
  sky: {
    label: 'Cerulean',
    swatch: 'bg-gradient-to-br from-sky-500 to-blue-600',
    text: 'text-sky-800 dark:text-sky-300',
    bar: 'bg-gradient-to-b from-sky-400 to-blue-600',
    gradient: 'bg-gradient-to-r from-sky-500 to-blue-600',
    softGradient: 'bg-gradient-to-br from-sky-50/90 via-blue-50/60 to-white dark:from-sky-950/45 dark:via-blue-950/25 dark:to-[#22201D]',
    chart: '#0284C7',
    chartEnd: '#3B82F6',
    softBg: 'bg-sky-50 dark:bg-sky-950/40',
    border: 'border-sky-300/90 dark:border-sky-700/70',
    checkBg: 'bg-gradient-to-br from-sky-500 to-blue-600 border-blue-600',
    checkBorder: 'border-stone-300 hover:border-sky-500 dark:border-stone-600 dark:hover:border-sky-400',
  },
  indigo: {
    label: 'Iris',
    swatch: 'bg-gradient-to-br from-indigo-500 to-violet-600',
    text: 'text-indigo-800 dark:text-indigo-300',
    bar: 'bg-gradient-to-b from-indigo-400 to-violet-600',
    gradient: 'bg-gradient-to-r from-indigo-500 to-violet-600',
    softGradient: 'bg-gradient-to-br from-indigo-50/90 via-violet-50/60 to-white dark:from-indigo-950/45 dark:via-violet-950/25 dark:to-[#22201D]',
    chart: '#4F46E5',
    chartEnd: '#7C3AED',
    softBg: 'bg-indigo-50 dark:bg-indigo-950/40',
    border: 'border-indigo-300/90 dark:border-indigo-700/70',
    checkBg: 'bg-gradient-to-br from-indigo-500 to-violet-600 border-indigo-600',
    checkBorder: 'border-stone-300 hover:border-indigo-500 dark:border-stone-600 dark:hover:border-indigo-400',
  },
  amber: {
    label: 'Marigold',
    swatch: 'bg-gradient-to-br from-amber-400 to-orange-500',
    text: 'text-amber-800 dark:text-amber-300',
    bar: 'bg-gradient-to-b from-amber-400 to-orange-500',
    gradient: 'bg-gradient-to-r from-amber-500 to-orange-500',
    softGradient: 'bg-gradient-to-br from-amber-50/95 via-orange-50/60 to-white dark:from-amber-950/45 dark:via-orange-950/25 dark:to-[#22201D]',
    chart: '#D97706',
    chartEnd: '#F97316',
    softBg: 'bg-amber-50 dark:bg-amber-950/40',
    border: 'border-amber-300/90 dark:border-amber-700/70',
    checkBg: 'bg-gradient-to-br from-amber-400 to-orange-500 border-amber-600',
    checkBorder: 'border-stone-300 hover:border-amber-500 dark:border-stone-600 dark:hover:border-amber-400',
  },
  rose: {
    label: 'Terracotta',
    swatch: 'bg-gradient-to-br from-rose-500 to-red-600',
    text: 'text-rose-800 dark:text-rose-300',
    bar: 'bg-gradient-to-b from-rose-400 to-red-500',
    gradient: 'bg-gradient-to-r from-rose-500 to-red-600',
    softGradient: 'bg-gradient-to-br from-rose-50/95 via-red-50/55 to-white dark:from-rose-950/45 dark:via-red-950/25 dark:to-[#22201D]',
    chart: '#E11D48',
    chartEnd: '#F43F5E',
    softBg: 'bg-rose-50 dark:bg-rose-950/40',
    border: 'border-rose-300/90 dark:border-rose-700/70',
    checkBg: 'bg-gradient-to-br from-rose-500 to-red-600 border-rose-600',
    checkBorder: 'border-stone-300 hover:border-rose-500 dark:border-stone-600 dark:hover:border-rose-400',
  },
};

export const COLOR_ORDER: AccentColor[] = ['emerald', 'teal', 'sky', 'indigo', 'amber', 'rose'];
