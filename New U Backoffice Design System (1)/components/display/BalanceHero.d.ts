import * as React from 'react';

export interface BalanceStat {
  label: string;
  value: string;
  /** Phosphor name for the white circular tile. */
  icon?: string;
}

/**
 * The wallet/balance hero — the ONLY large coloured surface in the product,
 * and it uses secondary-500 (#1174C6), never brand blue.
 *
 * One per screen. Radius 16, white 20% ring, one diagonal sheen at 18% maximum,
 * inner stat tiles at white 12% with radius 8 and padding 12.
 *
 * @startingPoint section="Display" subtitle="Wallet hero with actions and stat tiles" viewport="700x260"
 */
export interface BalanceHeroProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'style'> {
  label?: string;
  /** Pre-formatted, e.g. "$5,913.84". */
  value: React.ReactNode;
  /** Buttons on white fill — pass `<Button variant="line">` style nodes. */
  actions?: React.ReactNode;
  /** Up to four. More than four means a table, not a hero. */
  stats?: BalanceStat[];
  style?: React.CSSProperties;
}

export declare function BalanceHero(props: BalanceHeroProps): React.JSX.Element;
