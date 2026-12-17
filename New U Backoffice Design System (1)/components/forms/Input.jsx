import React from 'react';

/**
 * Text field. The stack never changes: label > 4 > field > 4 > helper.
 * Field padding is 9px 12px — an odd number from the Figma file that optically
 * centres a 14px value in 40px. Do not round it to 8 or 10.
 */
export function Input({
  label,
  helper,
  error,
  value,
  placeholder,
  size = 'medium',
  prefix,
  suffix,
  icon,
  disabled = false,
  id,
  onChange,
  style,
  ...rest
}) {
  const [focus, setFocus] = React.useState(false);
  const [hover, setHover] = React.useState(false);
  const autoId = React.useId();
  const fieldId = id || autoId;
  const helpId = fieldId + '-help';

  const ring = error
    ? 'inset 0 0 0 1px var(--nf-border-danger-bold)'
    : focus
      ? 'inset 0 0 0 1px var(--nf-border-brand-bold), var(--nf-focus-ring)'
      : hover && !disabled
        ? 'var(--nf-ring-hover)'
        : 'var(--nf-ring-default)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--nf-space-xs)', ...style }}>
      {label && (
        <label
          htmlFor={fieldId}
          style={{
            fontFamily: 'var(--nf-font-sans)',
            fontWeight: 'var(--nf-weight-regular)',
            fontSize: 'var(--nf-fs-14)',
            lineHeight: 1.5,
            color: disabled ? 'var(--nf-text-disabled)' : 'var(--nf-text-primary)',
          }}
        >
          {label}
        </label>
      )}

      <div
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--nf-space-xs-2)',
          height: size === 'small' ? 32 : 40,
          padding: '9px 12px',
          borderRadius: 'var(--nf-radius-lg)',
          background: disabled ? 'var(--nf-bg-subtle)' : 'var(--nf-bg-canvas)',
          boxShadow: ring,
          transition: 'box-shadow var(--nf-dur-instant) var(--nf-ease-standard)',
        }}
      >
        {icon && <i className={'ph ph-' + icon} style={{ fontSize: 16, lineHeight: 1, color: 'var(--nf-icon-contrast)', flexShrink: 0 }} />}
        {prefix && (
          <span style={{ fontWeight: 'var(--nf-weight-semibold)', fontSize: 'var(--nf-fs-14)', color: 'var(--nf-text-contrast)', flexShrink: 0 }}>
            {prefix}
          </span>
        )}
        <input
          id={fieldId}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          onChange={onChange}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          aria-invalid={error ? true : undefined}
          aria-describedby={helper || error ? helpId : undefined}
          style={{
            flex: '1 1 auto',
            minWidth: 0,
            border: 'none',
            outline: 'none',
            background: 'transparent',
            fontFamily: 'var(--nf-font-sans)',
            fontWeight: 'var(--nf-weight-medium)',
            fontSize: size === 'small' ? 'var(--nf-fs-12)' : 'var(--nf-fs-14)',
            lineHeight: 'var(--nf-lh-default)',
            color: disabled ? 'var(--nf-text-disabled)' : 'var(--nf-text-primary)',
          }}
          {...rest}
        />
        {error && <i className="ph ph-warning" style={{ fontSize: 16, lineHeight: 1, color: 'var(--nf-icon-danger)', flexShrink: 0 }} />}
        {!error && suffix}
      </div>

      {(error || helper) && (
        <span
          id={helpId}
          style={{
            fontWeight: 'var(--nf-weight-regular)',
            fontSize: 'var(--nf-fs-12)',
            lineHeight: 1.5,
            color: error ? 'var(--nf-text-danger)' : disabled ? 'var(--nf-text-disabled)' : 'var(--nf-text-contrast)',
          }}
        >
          {error || helper}
        </span>
      )}
    </div>
  );
}
