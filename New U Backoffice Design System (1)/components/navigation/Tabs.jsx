import React from 'react';

/**
 * Tabs. Row height 50, padding 14px 16px, gap 16, label 16/500.
 * Labels align to flex-START — the 14px top padding is what optically centres
 * them in 50px.
 *
 * Figma draws the active tab with a 1px brand box on top/left/right plus the 2px
 * bottom; build keeps ONLY the 2px bottom edge.
 */
export function Tabs({ tabs = [], activeId, onChange, style, ...rest }) {
  return (
    <div
      role="tablist"
      style={{
        display: 'flex',
        gap: 'var(--nf-space-base)',
        height: 'var(--nf-h-tab-row)',
        borderBottom: 'var(--nf-divider-solid)',
        ...style,
      }}
      {...rest}
    >
      {tabs.map((t) => {
        const active = t.id === activeId;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={active}
            disabled={t.disabled}
            onClick={() => !t.disabled && onChange && onChange(t.id)}
            style={{
              height: 'var(--nf-h-tab-row)',
              padding: '14px 16px',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'center',
              gap: 'var(--nf-space-xs-2)',
              border: 'none',
              borderBottom: active ? 'var(--nf-tab-active-underline)' : '2px solid transparent',
              marginBottom: -1,
              background: 'transparent',
              fontFamily: 'var(--nf-font-sans)',
              fontWeight: 'var(--nf-weight-medium)',
              fontSize: 'var(--nf-fs-16)',
              lineHeight: 'var(--nf-lh-default)',
              color: t.disabled ? 'var(--nf-text-disabled)' : active ? 'var(--nf-text-brand)' : 'var(--nf-text-contrast)',
              cursor: t.disabled ? 'not-allowed' : 'pointer',
              whiteSpace: 'nowrap',
              transition: 'color var(--nf-dur-instant) var(--nf-ease-standard)',
            }}
          >
            {t.label}
            {t.count != null && (
              <span style={{ fontWeight: 'var(--nf-weight-medium)', fontSize: 'var(--nf-fs-12)', color: 'var(--nf-text-contrast)' }}>
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Filters what is already on screen. Two to four short options only. */
export function SegmentedControl({ options = [], value, onChange, style, ...rest }) {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignSelf: 'flex-start',
        padding: 2,
        gap: 2,
        borderRadius: 'var(--nf-radius-lg)',
        background: 'var(--nf-bg-muted)',
        ...style,
      }}
      {...rest}
    >
      {options.map((o) => {
        const opt = typeof o === 'string' ? { value: o, label: o } : o;
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange && onChange(opt.value)}
            style={{
              height: 28,
              padding: '0 12px',
              border: 'none',
              borderRadius: 6,
              background: active ? 'var(--nf-bg-canvas)' : 'transparent',
              boxShadow: active ? '0 1px 2px 0 rgba(12,17,28,0.06)' : 'none',
              fontFamily: 'var(--nf-font-sans)',
              fontWeight: 'var(--nf-weight-medium)',
              fontSize: 'var(--nf-fs-12)',
              lineHeight: 'var(--nf-lh-default)',
              color: active ? 'var(--nf-text-primary)' : 'var(--nf-text-contrast)',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'background var(--nf-dur-instant) var(--nf-ease-standard)',
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/** Range pills for charts. Inactive white with a ring; active filled brand. */
export function RangePills({ options = [], value, onChange, style, ...rest }) {
  return (
    <div style={{ display: 'flex', gap: 6, ...style }} {...rest}>
      {options.map((o) => {
        const active = o === value;
        return (
          <button
            key={o}
            type="button"
            aria-pressed={active}
            onClick={() => onChange && onChange(o)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              height: 28,
              padding: '2px 12px',
              border: 'none',
              borderRadius: 'var(--nf-radius-full)',
              background: active ? 'var(--nf-bg-primary-default)' : 'var(--nf-bg-canvas)',
              boxShadow: active ? 'none' : 'var(--nf-ring-default)',
              fontFamily: 'var(--nf-font-sans)',
              fontWeight: 'var(--nf-weight-medium)',
              fontSize: 'var(--nf-fs-12)',
              lineHeight: 'var(--nf-lh-default)',
              color: active ? 'var(--nf-text-white)' : 'var(--nf-text-contrast)',
              cursor: 'pointer',
            }}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

/** Breadcrumb. The last entry is the current page and is not a link. */
export function Breadcrumb({ items = [], onNavigate, style, ...rest }) {
  return (
    <nav aria-label="Breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: 'var(--nf-space-xs-2)', ...style }} {...rest}>
      {items.map((it, i) => {
        const last = i === items.length - 1;
        const label = typeof it === 'string' ? it : it.label;
        return (
          <React.Fragment key={label + i}>
            {i > 0 && <i className="ph ph-caret-right" aria-hidden="true" style={{ fontSize: 12, lineHeight: 1, color: 'var(--nf-icon-disabled)' }} />}
            <span
              onClick={() => !last && onNavigate && onNavigate(typeof it === 'string' ? it : it.id)}
              aria-current={last ? 'page' : undefined}
              style={{
                fontFamily: 'var(--nf-font-sans)',
                fontWeight: last ? 'var(--nf-weight-semibold)' : 'var(--nf-weight-medium)',
                fontSize: 'var(--nf-fs-12)',
                lineHeight: 'var(--nf-lh-default)',
                color: last ? 'var(--nf-text-primary)' : 'var(--nf-text-contrast)',
                cursor: last ? 'default' : 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {label}
            </span>
          </React.Fragment>
        );
      })}
    </nav>
  );
}
