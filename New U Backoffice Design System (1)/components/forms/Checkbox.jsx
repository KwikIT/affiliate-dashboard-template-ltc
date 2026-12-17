import React from 'react';

/** Checkbox. 20 (medium) or 16 (small, for table headers). Radius 4. */
export function Checkbox({
  checked = false,
  indeterminate = false,
  label,
  size = 'medium',
  error = false,
  disabled = false,
  id,
  onChange,
  style,
  ...rest
}) {
  const box = size === 'small' ? 16 : 20;
  const autoId = React.useId();
  const fieldId = id || autoId;

  const fill = disabled
    ? 'var(--nf-bg-muted)'
    : (checked || indeterminate) ? 'var(--nf-bg-primary-default)' : 'var(--nf-bg-canvas)';
  const ring = disabled
    ? 'var(--nf-ring-default)'
    : error ? 'inset 0 0 0 1px var(--nf-border-danger-bold)'
    : (checked || indeterminate) ? 'inset 0 0 0 1px var(--nf-bg-primary-pressed)'
    : 'inset 0 0 0 1px var(--nf-border-primary)';

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nf-space-xs-2)', ...style }}>
      <span style={{ position: 'relative', width: box, height: box, flexShrink: 0 }}>
        <input
          id={fieldId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={onChange}
          ref={(el) => { if (el) el.indeterminate = indeterminate && !checked; }}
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
            borderRadius: 'var(--nf-radius-md)',
            background: fill,
            boxShadow: ring,
            transition: 'background var(--nf-dur-fast) var(--nf-ease-standard), box-shadow var(--nf-dur-fast) var(--nf-ease-standard)',
          }}
        >
          {indeterminate && !checked && (
            <span style={{ width: Math.round(box * 0.45), height: 2, borderRadius: 1, background: 'var(--nf-icon-white)' }} />
          )}
          {checked && (
            <i className="ph-bold ph-check" style={{ fontSize: Math.round(box * 0.65), lineHeight: 1, color: 'var(--nf-icon-white)' }} />
          )}
        </span>
      </span>

      {label && (
        <label
          htmlFor={fieldId}
          style={{
            fontFamily: 'var(--nf-font-sans)',
            fontWeight: 'var(--nf-weight-medium)',
            fontSize: size === 'small' ? 'var(--nf-fs-12)' : 'var(--nf-fs-14)',
            lineHeight: 'var(--nf-lh-default)',
            color: disabled ? 'var(--nf-text-disabled)' : 'var(--nf-text-primary)',
            cursor: disabled ? 'not-allowed' : 'pointer',
          }}
        >
          {label}
        </label>
      )}
    </div>
  );
}
