import * as React from 'react';

/** Linear progress — rank advancement, volume toward a threshold, upload state. */
export interface ProgressBarProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'style'> {
  value?: number;
  max?: number;
  /** Left caption, e.g. "1,840 / 2,500 BV". */
  label?: React.ReactNode;
  /** Right caption, e.g. "74%". */
  valueLabel?: React.ReactNode;
  height?: number;
  tone?: 'brand' | 'success' | 'warning';
  style?: React.CSSProperties;
}

export declare function ProgressBar(props: ProgressBarProps): React.JSX.Element;
