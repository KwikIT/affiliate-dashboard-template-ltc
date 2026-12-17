import React from 'react';

/** Label + delta + a 32/600 figure, with an optional 40px brand icon tile. */
export function MetricCard({ label, value, delta, deltaDirection = 'up', caption, icon, style, ...rest }) {
  const deltaColor =
    deltaDirection === 'up' ? 'var(--nf-money-credit)' :
    deltaDirection === 'down' ? 'var(--nf-money-refund)' : 'var(--nf-money-pending)';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--nf-space-md)',
        padding: 'var(--nf-card-pad)',
        borderRadius: 'var(--nf-radius-xl)',
        background: 'var(--nf-bg-canvas)',
        boxShadow: 'var(--nf-e1-card)',
        ...style,
      }}
      {...rest}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--nf-space-sm)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--nf-space-xs)', minWidth: 0 }}>
          <span style={{ fontFamily: 'var(--nf-font-sans)', fontWeight: 'var(--nf-weight-medium)', fontSize: 'var(--nf-fs-14)', lineHeight: 'var(--nf-lh-default)', color: 'var(--nf-text-subtle)' }}>
            {label}
          </span>
          {(delta || caption) && (
            <span style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--nf-space-xs)' }}>
              {delta && (
                <span style={{ fontWeight: 'var(--nf-weight-medium)', fontSize: 'var(--nf-fs-12)', lineHeight: 'var(--nf-lh-default)', color: deltaColor }}>
                  {delta}
                </span>
              )}
              {caption && (
                <span style={{ fontWeight: 'var(--nf-weight-regular)', fontSize: 'var(--nf-fs-12)', lineHeight: 'var(--nf-lh-default)', color: 'var(--nf-text-contrast)' }}>
                  {caption}
                </span>
              )}
            </span>
          )}
        </div>
        {icon && (
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 40,
              height: 40,
              flexShrink: 0,
              borderRadius: 'var(--nf-radius-lg)',
              background: 'var(--nf-bg-info-surface)',
            }}
          >
            <i className={'ph ph-' + icon} style={{ fontSize: 20, lineHeight: 1, color: 'var(--nf-icon-brand)' }} />
          </span>
        )}
      </div>

      <span
        style={{
          fontFamily: 'var(--nf-font-sans)',
          fontWeight: 'var(--nf-weight-semibold)',
          fontSize: 'var(--nf-fs-32)',
          lineHeight: 'var(--nf-lh-display)',
          color: 'var(--nf-text-primary)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value}
      </span>
    </div>
  );
}
