import React from 'react';

const SIZES = {
  small:  { height: 32, padding: '12px 8px',  icon: 16, fontSize: 12 },
  medium: { height: 40, padding: '12px 10px', icon: 20, fontSize: 14 },
};

const STYLES = {
  primary: {
    rest:     { background: 'var(--nf-bg-primary-default)', color: 'var(--nf-text-white)', boxShadow: 'inset 0 0 0 1px var(--nf-bg-primary-pressed), var(--nf-button-sheen)' },
    hover:    { background: 'var(--nf-bg-primary-hovered)' },
    disabled: { background: 'var(--nf-bg-primary-disabled)', color: 'var(--nf-text-disabled)', boxShadow: 'none' },
  },
  line: {
    rest:     { background: 'var(--nf-bg-canvas)', color: 'var(--nf-text-primary)', boxShadow: 'var(--nf-e1-card)' },
    hover:    { background: 'var(--nf-bg-subtle)', boxShadow: 'var(--nf-ring-hover), 0 1px 3px 0 rgba(12,17,28,0.04), 0 1px 2px 0 rgba(12,17,28,0.05)' },
    disabled: { background: 'var(--nf-bg-subtle)', color: 'var(--nf-text-disabled)', boxShadow: 'var(--nf-ring-default)' },
  },
  text: {
    rest:     { background: 'transparent', color: 'var(--nf-text-brand)', boxShadow: 'none' },
    hover:    { background: 'var(--nf-bg-info-surface)' },
    disabled: { background: 'transparent', color: 'var(--nf-text-disabled)', boxShadow: 'none' },
  },
  destructive: {
    rest:     { background: 'var(--nf-bg-error-default)', color: 'var(--nf-text-white)', boxShadow: 'inset 0 0 0 1px var(--nf-red-700), var(--nf-button-sheen)' },
    hover:    { background: 'var(--nf-bg-error-hovered)' },
    disabled: { background: 'var(--nf-bg-error-disabled)', color: 'var(--nf-red-300)', boxShadow: 'none' },
  },
};

/**
 * The one action control. Exactly one primary per screen region.
 * Padding is 12px vertical at BOTH sizes — only the horizontal value changes.
 */
export function Button({
  children,
  variant = 'primary',
  size = 'medium',
  icon = null,
  trailingIcon = null,
  disabled = false,
  loading = false,
  fullWidth = false,
  type = 'button',
  onClick,
  style,
  ...rest
}) {
  const [hover, setHover] = React.useState(false);
  const s = SIZES[size] || SIZES.medium;
  const v = STYLES[variant] || STYLES.primary;
  const state = disabled ? v.disabled : hover ? { ...v.rest, ...v.hover } : v.rest;

  return (
    <button
      type={type}
      disabled={disabled || loading}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: fullWidth ? 'flex' : 'inline-flex',
        width: fullWidth ? '100%' : undefined,
        height: s.height,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 'var(--nf-space-xs)',
        padding: s.padding,
        borderRadius: 'var(--nf-radius-lg)',
        border: 'none',
        fontFamily: 'var(--nf-font-sans)',
        fontWeight: 'var(--nf-weight-medium)',
        fontSize: s.fontSize,
        lineHeight: 'var(--nf-lh-default)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        transition: 'background var(--nf-dur-instant) var(--nf-ease-standard), box-shadow var(--nf-dur-instant) var(--nf-ease-standard)',
        ...state,
        ...style,
      }}
      {...rest}
    >
      {loading ? <Spinner size={s.icon} /> : icon ? <Glyph name={icon} size={s.icon} /> : null}
      {children != null && <span>{children}</span>}
      {!loading && trailingIcon ? <Glyph name={trailingIcon} size={s.icon} /> : null}
    </button>
  );
}

function Glyph({ name, size }) {
  return <i className={'ph ph-' + name} style={{ fontSize: size, lineHeight: 1, flexShrink: 0 }} />;
}

function Spinner({ size }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ flexShrink: 0 }} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.28" strokeWidth="3" />
      <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
        <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.7s" repeatCount="indefinite" />
      </path>
    </svg>
  );
}
