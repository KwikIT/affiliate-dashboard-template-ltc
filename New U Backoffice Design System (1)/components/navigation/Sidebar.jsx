import React from 'react';
import { Logo } from '../brand/Logo.jsx';

/**
 * Primary nav. Figma: Sidebar v2, node 8681:32593.
 * 256 wide (72 collapsed), #F8FAFC fill, REAL 1px border — it is app chrome and
 * must meet the header flush, so it does not use the inset-ring mechanic.
 */
export function Sidebar({
  items = [],
  utilityItems = [],
  activeId,
  collapsed = false,
  basePath = '',
  onNavigate,
  onToggleCollapse,
  style,
  ...rest
}) {
  return (
    <aside
      style={{
        position: 'sticky',
        top: 0,
        flex: '0 0 ' + (collapsed ? 72 : 256) + 'px',
        width: collapsed ? 72 : 256,
        height: '100vh',
        background: 'var(--nf-bg-subtle)',
        border: 'var(--nf-divider-solid)',
        display: 'flex',
        flexDirection: 'column',
        ...style,
      }}
      {...rest}
    >
      <div
        style={{
          height: 'var(--nf-sidebar-brand-h)',
          padding: collapsed ? 0 : '0 20px',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
        }}
      >
        <Logo variant={collapsed ? 'mark' : 'full'} height={collapsed ? 22 : 24} basePath={basePath} />
        {!collapsed && (
          <button
            type="button"
            aria-label="Collapse navigation"
            onClick={onToggleCollapse}
            style={{ display: 'flex', border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', color: 'var(--nf-icon-contrast)' }}
          >
            <i className="ph ph-arrow-line-left" style={{ fontSize: 16, lineHeight: 1 }} />
          </button>
        )}
      </div>

      <div style={{ padding: '4px 20px', flexShrink: 0 }}>
        <div style={{ height: 0, borderTop: 'var(--nf-divider-dashed)' }} />
      </div>

      <nav
        style={{
          padding: collapsed ? '16px 18px 20px' : '16px 20px 20px',
          flex: '1 1 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--nf-space-xl2)',
          justifyContent: 'space-between',
          overflowY: 'auto',
        }}
      >
        <NavGroup items={items} activeId={activeId} collapsed={collapsed} onNavigate={onNavigate} />
        {utilityItems.length > 0 && (
          <NavGroup items={utilityItems} activeId={activeId} collapsed={collapsed} onNavigate={onNavigate} />
        )}
      </nav>
    </aside>
  );
}

function NavGroup({ items, activeId, collapsed, onNavigate }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--nf-space-xs)' }}>
      {items.map((it) => (
        <NavItem
          key={it.id}
          {...it}
          collapsed={collapsed}
          active={it.id === activeId}
          onClick={() => onNavigate && onNavigate(it.id)}
        />
      ))}
    </div>
  );
}

/**
 * One nav row. Height 36, radius 4 (chrome, not control), icon 18, label 14/600.
 * Hover and active share the #F1F4F8 fill — only COLOUR marks the active route.
 * Never a left bar, a bolder weight, a filled icon, or a brand fill.
 */
export function NavItem({ icon, label, count, active = false, disabled = false, collapsed = false, onClick, style, ...rest }) {
  const [hover, setHover] = React.useState(false);
  const tint = disabled ? 'var(--nf-text-disabled)' : active ? 'var(--nf-text-brand)' : 'var(--nf-text-subtle)';
  const fill = disabled ? 'transparent' : active || hover ? 'var(--nf-bg-muted)' : 'transparent';

  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: collapsed ? 'center' : 'flex-start',
        gap: 'var(--nf-space-xs-2)',
        width: collapsed ? 36 : '100%',
        height: 'var(--nf-h-nav-item)',
        padding: 'var(--nf-space-xs-2)',
        border: 'none',
        borderRadius: 'var(--nf-radius-md)',
        background: fill,
        color: tint,
        fontFamily: 'var(--nf-font-sans)',
        fontWeight: 'var(--nf-weight-semibold)',
        fontSize: 'var(--nf-fs-14)',
        lineHeight: 'var(--nf-lh-default)',
        textAlign: 'left',
        cursor: disabled ? 'not-allowed' : 'pointer',
        transition: 'background var(--nf-dur-instant) var(--nf-ease-standard), color var(--nf-dur-instant) var(--nf-ease-standard)',
        ...style,
      }}
      {...rest}
    >
      <i className={'ph ph-' + icon} style={{ fontSize: 18, lineHeight: 1, flexShrink: 0 }} />
      {!collapsed && <span style={{ flexGrow: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>}
      {!collapsed && count != null && (
        <span
          style={{
            marginLeft: 'auto',
            display: 'inline-flex',
            alignItems: 'center',
            height: 20,
            padding: '2px 6px',
            borderRadius: 'var(--nf-radius-full)',
            background: 'var(--nf-bg-info-surface)',
            fontWeight: 'var(--nf-weight-semibold)',
            fontSize: 11,
            lineHeight: 1.3,
            color: 'var(--nf-text-brand)',
          }}
        >
          {count > 99 ? '99+' : count}
        </span>
      )}
    </button>
  );
}
