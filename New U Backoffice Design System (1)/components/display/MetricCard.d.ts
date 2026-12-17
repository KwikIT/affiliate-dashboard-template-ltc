import * as React from 'react';

/**
 * A single headline number. Value is 32/600 with tabular figures — the figure
 * is NEVER coloured by brand; colour on the delta only.
 *
 * @startingPoint section="Display" subtitle="Headline number with delta and icon tile" viewport="700x180"
 */
export interface MetricCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'style'> {
  label: React.ReactNode;
  /** Pre-formatted: "$8,412.00", "1,240 BV", "74%". */
  value: React.ReactNode;
  /** e.g. "+18.2%". Coloured by `deltaDirection`. */
  delta?: React.ReactNode;
  deltaDirection?: 'up' | 'down' | 'flat';
  /** Sits after the delta at 12/400, e.g. "from last month". */
  caption?: React.ReactNode;
  /** Phosphor name for the 40x40 brand-tinted tile, top-right. */
  icon?: string;
  style?: React.CSSProperties;
}

export declare function MetricCard(props: MetricCardProps): React.JSX.Element;
