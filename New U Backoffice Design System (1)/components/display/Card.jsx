import React from 'react';

const VARIANTS = {
  panel:   { radius: 'var(--nf-radius-xl)', padding: 'var(--nf-card-pad)', gap: 'var(--nf-space-md)' },
  feature: { radius: 'var(--nf-radius-2xl)', padding: 'var(--nf-card-pad)', gap: 'var(--nf-space-md)' },
  flat:    { radius: 'var(--nf-radius-lg)', padding: 'var(--nf-space-sm)', gap: 'var(--nf-space-xs-2)' },
};

/**
 * The container. Radius 12 for panels, 16 for features; padding 20 either way.
 * Selected swaps the ring to #97A3B6 — never a coloured left border.
 */
export function Card({
  children,
  variant = 'panel',
  selected = false,
  interactive = false,
  title,
  action,
  style,
  onClick,
  ...rest
}) {
  const [hover, setHover] = React.useState(false);
  const v = VARIANTS[variant] || VARIANTS.panel;

  const shadow = selected
    ? 'var(--nf-e1-card-selected)'
    : interactive && hover
      ? 'var(--nf-ring-hover), 0 1px 3px 0 rgba(12,17,28,0.04), 0 1px 2px 0 rgba(12,17,28,0.05)'
      : variant === 'flat' ? 'var(--nf-ring-default)' : 'var(--nf-e1-card)';

  return (
    <div
      onClick={onClick}
      onMouseEnter={() => interactive && setHover(true)}
      onMouseLeave={() => interactive && setHover(false)}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: v.gap,
        padding: v.padding,
        borderRadius: v.radius,
        background: variant === 'flat' ? 'var(--nf-bg-subtle)' : 'var(--nf-bg-canvas)',
        boxShadow: shadow,
        cursor: interactive ? 'pointer' : undefined,
        transition: 'box-shadow var(--nf-dur-instant) var(--nf-ease-standard)',
        ...style,
      }}
      {...rest}
    >
      {(title || action) && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--nf-space-sm)' }}>
          {title && (
            <span style={{ fontFamily: 'var(--nf-font-sans)', fontWeight: 'var(--nf-weight-semibold)', fontSize: 'var(--nf-fs-16)', lineHeight: 'var(--nf-lh-default)', color: 'var(--nf-text-primary)' }}>
              {title}
            </span>
          )}
          {action}
        </div>
      )}
      {children}
    </div>
  );
}
