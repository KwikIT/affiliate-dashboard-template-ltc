import React from 'react';

const SIZES = {
  medium: { w: 36, h: 20, knob: 16 },
  small:  { w: 28, h: 16, knob: 12 },
};

/**
 * Toggle. The geometry is exact and unusual — 36x20 track, 2px padding,
 * 16px knob, track radius 40, knob radius 12. Copy it verbatim.
 * Toggles apply IMMEDIATELY and need no Save.
 */
export function Toggle({
  checked = false,
  label,
  size = 'medium',
  disabled = false,
  id,
  onChange,
  style,
  ...rest
}) {
  const s = SIZES[size] || SIZES.medium;
  const autoId = React.useId();
  const fieldId = id || autoId;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, ...style }}>
      <span style={{ position: 'relative', width: s.w, height: s.h, flexShrink: 0 }}>
        <input
          id={fieldId}
          type="checkbox"
          role="switch"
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
            justifyContent: checked ? 'flex-end' : 'flex-start',
            padding: 2,
            borderRadius: 40,
            background: disabled ? 'var(--nf-bg-muted)' : checked ? 'var(--nf-bg-primary-default)' : 'var(--nf-bg-bold)',
            boxShadow: disabled ? 'var(--nf-ring-default)' : 'none',
            transition: 'background var(--nf-dur-fast) var(--nf-ease-standard)',
          }}
        >
          <span
            style={{
              width: s.knob,
              height: s.knob,
              borderRadius: 12,
              background: 'var(--nf-white)',
              boxShadow: disabled ? 'none' : 'var(--nf-pill-knob)',
              transition: 'transform var(--nf-dur-fast) var(--nf-ease-standard)',
            }}
          />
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
