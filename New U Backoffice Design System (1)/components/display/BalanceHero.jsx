import React from 'react';

/**
 * The one large coloured surface in the product — and it uses SECONDARY #1174C6,
 * not brand blue. Radius 16, white 20% ring, one diagonal sheen at 18% max,
 * inner tiles at white 12%. One per screen.
 */
export function BalanceHero({ label = 'Total balance', value, actions, stats = [], style, ...rest }) {
  return (
    <div
      style={{
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--nf-space-md)',
        padding: 'var(--nf-card-pad)',
        borderRadius: 'var(--nf-radius-2xl)',
        background: 'var(--nf-bg-secondary-default)',
        boxShadow: 'var(--nf-ring-on-color)',
        ...style,
      }}
      {...rest}
    >
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          right: -60,
          top: -160,
          width: 620,
          height: 340,
          borderRadius: 'var(--nf-radius-full)',
          background: 'linear-gradient(265.9deg, rgba(255,255,255,0) 31.49%, rgba(255,255,255,0.18) 99.86%)',
          pointerEvents: 'none',
        }}
      />

      <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', gap: 'var(--nf-space-base)', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 auto', minWidth: 0 }}>
          <span style={{ fontFamily: 'var(--nf-font-sans)', fontWeight: 'var(--nf-weight-medium)', fontSize: 'var(--nf-fs-14)', lineHeight: 'var(--nf-lh-default)', color: 'rgba(255,255,255,0.85)' }}>
            {label}
          </span>
          <span style={{ fontFamily: 'var(--nf-font-sans)', fontWeight: 'var(--nf-weight-semibold)', fontSize: 'var(--nf-fs-32)', lineHeight: 'var(--nf-lh-display)', color: 'var(--nf-white)', fontVariantNumeric: 'tabular-nums' }}>
            {value}
          </span>
        </div>
        {actions && <div style={{ display: 'flex', gap: 'var(--nf-space-xs-2)', flexShrink: 0 }}>{actions}</div>}
      </div>

      {stats.length > 0 && (
        <>
          <div style={{ position: 'relative', height: 1, background: 'rgba(255,255,255,0.25)' }} />
          <div
            style={{
              position: 'relative',
              display: 'grid',
              gridTemplateColumns: 'repeat(' + Math.min(stats.length, 4) + ', minmax(0, 1fr))',
              gap: 'var(--nf-space-sm)',
            }}
          >
            {stats.map((s, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 'var(--nf-space-sm)',
                  padding: 'var(--nf-space-sm)',
                  borderRadius: 'var(--nf-radius-lg)',
                  background: 'rgba(255,255,255,0.12)',
                  boxShadow: 'var(--nf-ring-on-color)',
                }}
              >
                {s.icon && (
                  <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, flexShrink: 0, borderRadius: 'var(--nf-radius-full)', background: 'var(--nf-white)' }}>
                    <i className={'ph ph-' + s.icon} style={{ fontSize: 18, lineHeight: 1, color: 'var(--nf-bg-secondary-default)' }} />
                  </span>
                )}
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                  <span style={{ fontWeight: 'var(--nf-weight-regular)', fontSize: 'var(--nf-fs-12)', lineHeight: 'var(--nf-lh-default)', color: 'rgba(255,255,255,0.85)' }}>{s.label}</span>
                  <span style={{ fontWeight: 'var(--nf-weight-semibold)', fontSize: 'var(--nf-fs-16)', lineHeight: 'var(--nf-lh-default)', color: 'var(--nf-white)', fontVariantNumeric: 'tabular-nums' }}>{s.value}</span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
