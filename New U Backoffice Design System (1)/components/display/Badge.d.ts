import * as React from 'react';

export type BadgeTone = 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'brand' | 'solid';

/**
 * Status pill — 24 tall, radius 999, padding 2px 8px, label 12/500.
 *
 * Tone maps to meaning, not decoration:
 * success = Paid / Delivered / Active · warning = Pending / Action needed
 * error = Failed / Declined / Refunded · info = Scheduled / In review
 * neutral = Draft / Paused / Archived · brand = rank or tier
 *
 * @startingPoint section="Display" subtitle="Status pills in every tone and style" viewport="700x150"
 */
export interface BadgeProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'style'> {
  children?: React.ReactNode;
  tone?: BadgeTone;
  /** 6px leading dot — the workhorse in ledgers and tables. */
  dot?: boolean;
  /** Phosphor icon name, 14px. Use instead of `dot`, not with it. */
  icon?: string | null;
  /** White fill with a tinted ring instead of a tinted fill. */
  outline?: boolean;
  size?: 'small' | 'medium';
  style?: React.CSSProperties;
}

export declare function Badge(props: BadgeProps): React.JSX.Element;
