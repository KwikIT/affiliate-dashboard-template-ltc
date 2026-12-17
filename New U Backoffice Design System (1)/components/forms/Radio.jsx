import React from 'react';

/** Radio. Same sizes as Checkbox; radius 999 and a 7px dot instead of a tick. */
export function Radio({
  checked = false,
  label,
  description,
  size = 'medium',
  error = false,
  disabled = false,
  name,
  id,
  onChange,
  style,
  ...rest
}) {
  const box = size === 'small' ? 16 : 20;
  const dot = size === 'small' ? 6 : 7;
  const autoId = React.useId();
  const fieldId = id || autoId;

  const fill = disabled ? 'var(--nf-bg-muted)' : checked ? 'var(--nf-bg-primary-default)' : 'var(--nf-bg-canvas)';
  const ring = disabled
    ? 'var(--nf-ring-default)'
    : error ? 'inset 0 0 0 1px var(--nf-border-danger-bold)'
    : checked ? 'inset 0 0 0 1px var(--nf-bg-primary-pressed)'
    : 'inset 0 0 0 1px var(--nf-border-primary)';

  return (
    <div style={{ display: 'flex', alignItems: description ? 'flex-start' : 'center', gap: 'var(--nf-space-xs-2)', ...style }}>
      <span style={{ position: 'relative', width: box, height: box, flexShrink: 0, marginTop: description ? 2 : 0 }}>
        <input
          id={fieldId}
          type="radio"
          name={name}
          checked={checked}
          disabled={disabled}
          onChange={onChange}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: disabled ? 'not-allowed' : 'pointer' }}
          {...rest}
        />
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 'var(--nf-radius-full)',
            background: fill,
            boxShadow: ring,
            transition: 'background var(--nf-dur-fast) var(--nf-ease-standard), box-shadow var(--nf-dur-fast) var(--nf-ease-standard)',
          }}
        >
          {checked && <span style={{ width: dot, height: dot, borderRadius: 'var(--nf-radius-full)', background: 'var(--nf-icon-white)' }} />}
        </span>
      </span>

      {(label || description) && (
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          {label && (
            <label
              htmlFor={fieldId}
              style={{
                fontFamily: 'var(--nf-font-sans)',
                fontWeight: description ? 'var(--nf-weight-semibold)' : 'var(--nf-weight-medium)',
                fontSize: 'var(--nf-fs-14)',
                lineHeight: 'var(--nf-lh-default)',
                color: disabled ? 'var(--nf-text-disabled)' : 'var(--nf-text-primary)',
                cursor: disabled ? 'not-allowed' : 'pointer',
              }}
            >
              {label}
            </label>
          )}
          {description && (
            <span style={{ fontWeight: 'var(--nf-weight-regular)', fontSize: 'var(--nf-fs-12)', lineHeight: 1.5, color: 'var(--nf-text-contrast)' }}>
              {description}
            </span>
          )}
        </span>
      )}
    </div>
  );
}
