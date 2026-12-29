import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';

interface ThemeToggleButtonProps {
  variant?: 'header' | 'icon' | 'sidebar' | 'floating';
  collapsed?: boolean;
  className?: string;
}

export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({
  variant = 'icon',
  collapsed = false,
  className = '',
}) => {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? 'Mode Terang' : 'Mode Gelap';
  const shortLabel = isDark ? 'Terang' : 'Gelap';
  const Icon = isDark ? Sun : Moon;

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        title={`Ganti ke ${label}`}
        aria-label={`Ganti ke ${label}`}
        aria-pressed={isDark}
        className={`w-full min-h-[40px] ${
          collapsed ? 'px-2 justify-center' : 'px-3 gap-2.5'
        } py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center transition-colors whitespace-nowrap ${className}`}
      >
        <Icon className="w-4 h-4 shrink-0" />
        {!collapsed && <span>{label}</span>}
      </button>
    );
  }

  if (variant === 'header') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        title={`Ganti ke ${label}`}
        aria-label={`Ganti ke ${label}`}
        aria-pressed={isDark}
        className={`px-2.5 py-1.5 short-landscape:py-1 rounded-xl border bg-white/15 hover:bg-white/25 border-white/25 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${className}`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span>{shortLabel}</span>
      </button>
    );
  }

  if (variant === 'floating') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        title={`Ganti ke ${label}`}
        aria-label={`Ganti ke ${label}`}
        aria-pressed={isDark}
        className={`px-3 py-2 rounded-xl bg-black/30 hover:bg-black/45 border border-white/20 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-sm shadow-md transition-colors whitespace-nowrap ${className}`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span>{shortLabel}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={`Ganti ke ${label}`}
      aria-label={`Ganti ke ${label}`}
      aria-pressed={isDark}
      className={`p-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white min-w-[38px] min-h-[38px] flex items-center justify-center transition-colors shrink-0 ${className}`}
    >
      <Icon className="w-4 h-4" />
    </button>
  );
};
