import React from 'react';

const TONES = {
  success:  { surface: 'var(--nf-bg-success-surface)', border: 'var(--nf-border-success)', dot: 'var(--nf-bg-success-default)', label: 'var(--nf-green-600)' },
  warning:  { surface: 'var(--nf-bg-warning-surface)', border: 'var(--nf-border-warning)', dot: 'var(--nf-bg-warning-default)', label: 'var(--nf-orange-700)' },
  error:    { surface: 'var(--nf-bg-error-surface)',   border: 'var(--nf-border-danger)',  dot: 'var(--nf-bg-error-default)',   label: 'var(--nf-red-700)' },
  info:     { surface: 'var(--nf-bg-info-surface)',    border: 'var(--nf-border-info)',    dot: 'var(--nf-bg-info-default)',    label: 'var(--nf-secondary-700)' },
  neutral:  { surface: 'var(--nf-bg-muted)',           border: 'var(--nf-border-primary-2)', dot: 'var(--nf-neutral-500)',     label: 'var(--nf-neutral-600)' },
  brand:    { surface: 'var(--nf-bg-info-surface)',    border: 'var(--nf-brand-200)',      dot: 'var(--nf-bg-primary-default)', label: 'var(--nf-text-brand)' },
  solid:    { surface: 'var(--nf-bg-primary-default)', border: 'transparent',              dot: 'var(--nf-white)',              label: 'var(--nf-text-white)' },
};

/**
 * Status pill. Geometry never changes: 24 tall, radius 999, padding 2px 8px,
 * gap 4, label 12/500. Only surface and label colour vary.
 *
 * Label colour is the 600/700 step on a tinted surface — the 500 step is for the
 * dot and for text on white. That one step is the difference between a legible
 * ledger and a washed-out one.
 */
export function Badge({
  children,
  tone = 'neutral',
  dot = false,
  icon = null,
  outline = false,
  size = 'small',
  style,
  ...rest
}) {
  const t = TONES[tone] || TONES.neutral;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 'var(--nf-space-xs)',
        height: size === 'medium' ? 28 : 24,
        padding: '2px 8px',
        borderRadius: 'var(--nf-radius-full)',
        background: outline ? 'var(--nf-bg-canvas)' : t.surface,
        boxShadow: outline ? 'inset 0 0 0 1px ' + t.border : 'none',
        fontFamily: 'var(--nf-font-sans)',
        fontWeight: 'var(--nf-weight-medium)',
        fontSize: 'var(--nf-fs-12)',
        lineHeight: 'var(--nf-lh-default)',
        color: t.label,
        whiteSpace: 'nowrap',
        ...style,
      }}
      {...rest}
    >
      {dot && <span style={{ width: 6, height: 6, borderRadius: 'var(--nf-radius-full)', background: t.dot, flexShrink: 0 }} />}
      {icon && <i className={'ph ph-' + icon} style={{ fontSize: 14, lineHeight: 1, flexShrink: 0 }} />}
      {children}
    </span>
  );
}
