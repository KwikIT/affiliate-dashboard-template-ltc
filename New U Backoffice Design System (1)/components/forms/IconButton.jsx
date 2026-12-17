import React from 'react';

const SIZES = { small: { box: 32, icon: 16 }, medium: { box: 40, icon: 20 } };

const STYLES = {
  line: {
    rest:  { background: 'var(--nf-bg-canvas)', color: 'var(--nf-icon-secondary)', boxShadow: 'var(--nf-e1-card)' },
    hover: { background: 'var(--nf-bg-subtle)', boxShadow: 'var(--nf-ring-hover), 0 1px 3px 0 rgba(12,17,28,0.04), 0 1px 2px 0 rgba(12,17,28,0.05)' },
  },
  chrome: {
    rest:  { background: 'var(--nf-bg-subtle)', color: 'var(--nf-icon-secondary)', boxShadow: 'none' },
    hover: { background: 'var(--nf-bg-muted)' },
  },
  ghost: {
    rest:  { background: 'transparent', color: 'var(--nf-icon-contrast)', boxShadow: 'none' },
    hover: { background: 'var(--nf-bg-muted)', color: 'var(--nf-icon-primary)' },
  },
  primary: {
    rest:  { background: 'var(--nf-bg-primary-default)', color: 'var(--nf-icon-white)', boxShadow: 'inset 0 0 0 1px var(--nf-bg-primary-pressed), var(--nf-button-sheen)' },
    hover: { background: 'var(--nf-bg-primary-hovered)' },
  },
};

/** Square icon-only action. 32 or 40, radius 8 — except chrome, which is radius 4. */
export function IconButton({
  icon,
  label,
  variant = 'line',
  size = 'medium',
  disabled = false,
  badge = false,
  onClick,
  style,
  ...rest
}) {
  const [hover, setHover] = React.useState(false);
  const s = SIZES[size] || SIZES.medium;
  const v = STYLES[variant] || STYLES.line;
  const state = disabled
    ? { background: v.rest.background, color: 'var(--nf-icon-disabled)', boxShadow: variant === 'line' ? 'var(--nf-ring-default)' : 'none' }
    : hover ? { ...v.rest, ...v.hover } : v.rest;

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        position: 'relative',
        width: s.box,
        height: s.box,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 0,
        border: 'none',
        borderRadius: variant === 'chrome' ? 'var(--nf-radius-md)' : 'var(--nf-radius-lg)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        transition: 'background var(--nf-dur-instant) var(--nf-ease-standard), box-shadow var(--nf-dur-instant) var(--nf-ease-standard)',
        ...state,
        ...style,
      }}
      {...rest}
    >
      <i className={'ph ph-' + icon} style={{ fontSize: s.icon, lineHeight: 1 }} />
      {badge && (
        <span
          style={{
            position: 'absolute',
            top: 6,
            right: 7,
            width: 7,
            height: 7,
            borderRadius: 'var(--nf-radius-full)',
            background: 'var(--nf-bg-error-default)',
            boxShadow: '0 0 0 2px ' + (variant === 'chrome' ? 'var(--nf-bg-subtle)' : 'var(--nf-bg-canvas)'),
          }}
        />
      )}
    </button>
  );
}
