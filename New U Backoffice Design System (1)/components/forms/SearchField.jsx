import React from 'react';

/**
 * App-chrome search. Deliberately NOT the form Input: 36 tall, radius 4,
 * recessed fill, gap 12, and a placeholder at weight 600.
 */
export function SearchField({
  value,
  placeholder = 'Search...',
  width = 448,
  onChange,
  style,
  ...rest
}) {
  const [focus, setFocus] = React.useState(false);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--nf-space-sm)',
        width,
        maxWidth: '100%',
        height: 'var(--nf-h-chrome)',
        padding: '8px 12px',
        borderRadius: 'var(--nf-radius-md)',
        background: 'var(--nf-bg-subtle)',
        boxShadow: focus ? 'inset 0 0 0 1px var(--nf-border-brand-bold), var(--nf-focus-ring)' : 'var(--nf-ring-default)',
        transition: 'box-shadow var(--nf-dur-instant) var(--nf-ease-standard)',
        ...style,
      }}
    >
      <i className="ph ph-magnifying-glass" style={{ fontSize: 20, lineHeight: 1, color: 'var(--nf-icon-contrast)', flexShrink: 0 }} />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={onChange}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={{
          flex: '1 1 auto',
          minWidth: 0,
          border: 'none',
          outline: 'none',
          background: 'transparent',
          fontFamily: 'var(--nf-font-sans)',
          fontWeight: 'var(--nf-weight-semibold)',
          fontSize: 'var(--nf-fs-14)',
          lineHeight: 'var(--nf-lh-default)',
          color: 'var(--nf-text-primary)',
        }}
        {...rest}
      />
    </div>
  );
}
