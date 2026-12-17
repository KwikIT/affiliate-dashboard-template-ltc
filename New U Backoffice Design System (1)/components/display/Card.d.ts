import * as React from 'react';

/**
 * The system's container. Padding is always 20; only radius varies.
 *
 * panel   radius 12 — charts, tables, lists, metrics. The default.
 * feature radius 16 — hero and feature surfaces.
 * flat    radius 8, `bg-subtle` fill — a recessed sub-panel INSIDE a card.
 *
 * Never add a coloured left-border accent strip.
 *
 * @startingPoint section="Display" subtitle="Panel, feature and selected containers" viewport="700x220"
 */
export interface CardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'style' | 'title'> {
  children?: React.ReactNode;
  variant?: 'panel' | 'feature' | 'flat';
  /** Swaps the ring to `ring-selected`. No fill change. */
  selected?: boolean;
  /** Enables the hover ring and a pointer cursor. */
  interactive?: boolean;
  /** Optional 16/600 header, rendered with `action` on the right. */
  title?: React.ReactNode;
  action?: React.ReactNode;
  style?: React.CSSProperties;
}

export declare function Card(props: CardProps): React.JSX.Element;
