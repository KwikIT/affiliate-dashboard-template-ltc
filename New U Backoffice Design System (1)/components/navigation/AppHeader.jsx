import React from 'react';
import { SearchField } from '../forms/SearchField.jsx';
import { IconButton } from '../forms/IconButton.jsx';

/** Top bar. Height 64, real 1px border on all four sides, padding 12px 40px. */
export function AppHeader({
  searchPlaceholder = 'Search...',
  searchValue,
  onSearchChange,
  chips,
  notificationCount = 0,
  initials = '',
  onNotificationClick,
  onAvatarClick,
  scrolled = false,
  style,
  ...rest
}) {
  return (
    <header
      style={{
        height: 'var(--nf-header-h)',
        flexShrink: 0,
        border: 'var(--nf-divider-solid)',
        padding: '12px var(--nf-content-pad-x)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 'var(--nf-space-lg)',
        background: 'var(--nf-bg-canvas)',
        boxShadow: scrolled ? 'var(--nf-e2-raised)' : 'none',
        overflow: 'hidden',
        transition: 'box-shadow var(--nf-dur-normal) var(--nf-ease-standard)',
        ...style,
      }}
      {...rest}
    >
      <SearchField placeholder={searchPlaceholder} value={searchValue} onChange={onSearchChange} style={{ maxWidth: '55%' }} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nf-space-xs-2)', flexShrink: 0 }}>
        {chips}
        <IconButton
          icon="bell-simple"
          label={notificationCount > 0 ? notificationCount + ' unread notifications' : 'Notifications'}
          variant="chrome"
          badge={notificationCount > 0}
          onClick={onNotificationClick}
          style={{ width: 'var(--nf-h-chrome)', height: 'var(--nf-h-chrome)' }}
        />
        <button
          type="button"
          aria-label="Your account"
          onClick={onAvatarClick}
          style={{
            width: 36,
            height: 36,
            padding: 2,
            border: 'none',
            borderRadius: 6,
            background: 'var(--nf-bg-muted)',
            display: 'flex',
            alignItems: 'center',
            cursor: 'pointer',
          }}
        >
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 'var(--nf-radius-md)',
              background: 'var(--nf-bg-canvas)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: 'var(--nf-font-sans)',
              fontWeight: 'var(--nf-weight-semibold)',
              fontSize: 'var(--nf-fs-14)',
              lineHeight: 'var(--nf-lh-default)',
              color: 'var(--nf-text-brand)',
            }}
          >
            {initials}
          </span>
        </button>
      </div>
    </header>
  );
}

/** Chrome context chip — rank, market or period. 36 tall, radius 4, subtle fill. */
export function HeaderChip({ icon, children, iconColor = 'var(--nf-icon-secondary)', style, ...rest }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 'var(--nf-space-xs-2)',
        height: 'var(--nf-h-chrome)',
        padding: '8px 12px',
        borderRadius: 'var(--nf-radius-md)',
        background: 'var(--nf-bg-subtle)',
        fontFamily: 'var(--nf-font-sans)',
        fontWeight: 'var(--nf-weight-semibold)',
        fontSize: 'var(--nf-fs-12)',
        lineHeight: 'var(--nf-lh-default)',
        color: 'var(--nf-text-subtle)',
        whiteSpace: 'nowrap',
        ...style,
      }}
      {...rest}
    >
      {icon && <i className={'ph ph-' + icon} style={{ fontSize: 18, lineHeight: 1, color: iconColor }} />}
      {children}
    </span>
  );
}
