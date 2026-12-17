import * as React from 'react';

/**
 * Square icon-only action. Always pass `label` — it becomes the accessible name.
 *
 * `chrome` is the header/app-frame treatment: 36-40px, radius 4, recessed fill.
 * Everything else is radius 8 like any other control.
 */
export interface IconButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
  /** Phosphor icon name without the prefix, e.g. "dots-three-vertical". */
  icon: string;
  /** Required. Accessible name and tooltip. */
  label: string;
  variant?: 'line' | 'chrome' | 'ghost' | 'primary';
  size?: 'small' | 'medium';
  disabled?: boolean;
  /** Unread dot, top-right. A bare dot — never a number. */
  badge?: boolean;
  style?: React.CSSProperties;
}

export declare function IconButton(props: IconButtonProps): React.JSX.Element;
