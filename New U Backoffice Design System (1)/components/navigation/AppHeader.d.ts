import * as React from 'react';

/**
 * The app's top bar. Height 64, real 1px border on all four sides,
 * padding 12px 40px — the horizontal padding matches the content column exactly.
 *
 * Sticky behaviour: gains `e2-raised` once content scrolls. Nothing else changes.
 *
 * @startingPoint section="Navigation" subtitle="Top bar with search, chips, notifications, avatar" viewport="700x120"
 */
export interface AppHeaderProps extends Omit<React.HTMLAttributes<HTMLElement>, 'style'> {
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: React.ChangeEventHandler<HTMLInputElement>;
  /** HeaderChip nodes — rank, market, period. */
  chips?: React.ReactNode;
  /** Above 0 shows the unread dot (a dot, never a number). */
  notificationCount?: number;
  /** Two letters, uppercase, no period. */
  initials?: string;
  onNotificationClick?: () => void;
  onAvatarClick?: () => void;
  /** Set true when the content below has scrolled. */
  scrolled?: boolean;
  style?: React.CSSProperties;
}

export interface HeaderChipProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'style'> {
  icon?: string;
  children?: React.ReactNode;
  iconColor?: string;
  style?: React.CSSProperties;
}

export declare function AppHeader(props: AppHeaderProps): React.JSX.Element;
export declare function HeaderChip(props: HeaderChipProps): React.JSX.Element;
