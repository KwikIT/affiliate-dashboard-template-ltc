import React from 'react';

/** Select. The form field shape with a trailing caret. Native <select> under the hood. */
export function Select({
  label,
  helper,
  error,
  value,
  options = [],
  placeholder,
  size = 'medium',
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
      : hover && !disabled ? 'var(--nf-ring-hover)' : 'var(--nf-ring-default)';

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
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          height: size === 'small' ? 32 : 40,
          padding: '9px 12px',
          borderRadius: 'var(--nf-radius-lg)',
          background: disabled ? 'var(--nf-bg-subtle)' : 'var(--nf-bg-canvas)',
          boxShadow: ring,
          transition: 'box-shadow var(--nf-dur-instant) var(--nf-ease-standard)',
        }}
      >
        <select
          id={fieldId}
          value={value}
          disabled={disabled}
          onChange={onChange}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          aria-describedby={helper || error ? helpId : undefined}
          style={{
            flex: '1 1 auto',
            minWidth: 0,
            appearance: 'none',
            WebkitAppearance: 'none',
            border: 'none',
            outline: 'none',
            background: 'transparent',
            paddingRight: 20,
            fontFamily: 'var(--nf-font-sans)',
            fontWeight: 'var(--nf-weight-medium)',
            fontSize: size === 'small' ? 'var(--nf-fs-12)' : 'var(--nf-fs-14)',
            lineHeight: 'var(--nf-lh-default)',
            color: disabled ? 'var(--nf-text-disabled)' : 'var(--nf-text-primary)',
            cursor: disabled ? 'not-allowed' : 'pointer',
          }}
          {...rest}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((o) => {
            const opt = typeof o === 'string' ? { value: o, label: o } : o;
            return <option key={opt.value} value={opt.value}>{opt.label}</option>;
          })}
        </select>
        <i
          className="ph ph-caret-down"
          aria-hidden="true"
          style={{ position: 'absolute', right: 12, fontSize: 16, lineHeight: 1, color: disabled ? 'var(--nf-icon-disabled)' : 'var(--nf-icon-contrast)', pointerEvents: 'none' }}
        />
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
