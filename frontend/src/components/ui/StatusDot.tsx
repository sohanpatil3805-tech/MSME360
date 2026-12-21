import { cn } from '../../lib/cn';

interface StatusDotProps {
  tone: 'ok' | 'warn' | 'danger' | 'neutral';
  pulse?: boolean;
}

const DOT_CLASSES: Record<StatusDotProps['tone'], string> = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  danger: 'bg-danger',
  neutral: 'bg-ink-subtle',
};

export function StatusDot({ tone, pulse = false }: StatusDotProps) {
  return (
    <span className="relative inline-flex h-2 w-2 shrink-0">
      {pulse && (
        <span
          className={cn(
            'absolute inline-flex h-full w-full animate-ping rounded-full opacity-60',
            DOT_CLASSES[tone],
          )}
        />
      )}
      <span className={cn('relative inline-flex h-2 w-2 rounded-full', DOT_CLASSES[tone])} />
    </span>
  );
}
