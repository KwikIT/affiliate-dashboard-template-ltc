import * as React from 'react';

/** Checkbox — 20px medium, 16px small (table headers and rows). Radius 4. */
export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'style' | 'size'> {
  checked?: boolean;
  /** Renders the 2px bar. Ignored when `checked` is true. */
  indeterminate?: boolean;
  label?: string;
  size?: 'small' | 'medium';
  error?: boolean;
  disabled?: boolean;
  style?: React.CSSProperties;
}

export declare function Checkbox(props: CheckboxProps): React.JSX.Element;
