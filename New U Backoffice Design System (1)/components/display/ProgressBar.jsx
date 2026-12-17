import React from 'react';

/** Track neutral-100, fill brand-500, height 8, radius 999. Never a gradient. */
export function ProgressBar({ value = 0, max = 100, label, valueLabel, height = 8, tone = 'brand', style, ...rest }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const fill =
    tone === 'success' ? 'var(--nf-bg-success-default)' :
    tone === 'warning' ? 'var(--nf-bg-warning-default)' : 'var(--nf-bg-primary-default)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--nf-space-xs)', ...style }} {...rest}>
      {(label || valueLabel) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--nf-space-sm)' }}>
          {label && (
            <span style={{ fontFamily: 'var(--nf-font-sans)', fontWeight: 'var(--nf-weight-medium)', fontSize: 'var(--nf-fs-12)', lineHeight: 'var(--nf-lh-default)', color: 'var(--nf-text-subtle)', fontVariantNumeric: 'tabular-nums' }}>
              {label}
            </span>
          )}
          {valueLabel && (
            <span style={{ fontFamily: 'var(--nf-font-sans)', fontWeight: 'var(--nf-weight-semibold)', fontSize: 'var(--nf-fs-12)', lineHeight: 'var(--nf-lh-default)', color: 'var(--nf-text-primary)', fontVariantNumeric: 'tabular-nums' }}>
              {valueLabel}
            </span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
        style={{ height, borderRadius: 'var(--nf-radius-full)', background: 'var(--nf-bg-muted)', overflow: 'hidden' }}
      >
        <div style={{ width: pct + '%', height: '100%', borderRadius: 'var(--nf-radius-full)', background: fill, transition: 'width var(--nf-dur-normal) var(--nf-ease-standard)' }} />
      </div>
    </div>
  );
}
