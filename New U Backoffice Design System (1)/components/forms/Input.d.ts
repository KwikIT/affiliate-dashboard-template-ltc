import * as React from 'react';

/**
 * Text field with the system's fixed stack: label > 4 > field > 4 > helper.
 *
 * Validate on blur, never on keystroke. An error REPLACES the helper line so the
 * field never changes height.
 *
 * @startingPoint section="Forms" subtitle="Labelled field with helper, error and affixes" viewport="700x200"
 */
export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'style' | 'size' | 'prefix'> {
  label?: string;
  /** Sits under the field at 12/400. Replaced by `error` when present. */
  helper?: string;
  /** Error message. Turns the ring and helper red and adds a warning glyph. */
  error?: string;
  size?: 'small' | 'medium';
  /** Leading static text, e.g. "$" for an amount field. */
  prefix?: React.ReactNode;
  /** Trailing node, e.g. a "Max" link. Hidden while `error` is set. */
  suffix?: React.ReactNode;
  /** Phosphor icon name rendered inside the field, before the value. */
  icon?: string;
  disabled?: boolean;
  style?: React.CSSProperties;
}

export declare function Input(props: InputProps): React.JSX.Element;
