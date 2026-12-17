import * as React from 'react';

export interface SelectOption {
  value: string;
  label: string;
}

/** Select — the Input shape with a trailing caret. Use for 5+ mutually exclusive options. */
export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'style' | 'size'> {
  label?: string;
  helper?: string;
  error?: string;
  /** Strings or {value,label} pairs. */
  options?: Array<string | SelectOption>;
  /** Renders as an empty-value first option. */
  placeholder?: string;
  size?: 'small' | 'medium';
  disabled?: boolean;
  style?: React.CSSProperties;
}

export declare function Select(props: SelectProps): React.JSX.Element;
