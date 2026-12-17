import * as React from 'react';

export type ButtonVariant = 'primary' | 'line' | 'text' | 'destructive';
export type ButtonSize = 'small' | 'medium';

/**
 * The one action control in the New U Life back office.
 *
 * Height 40 (medium) or 32 (small), radius 8, label at weight 500.
 * Primary carries the inner sheen from the Figma file — never a drop shadow,
 * never a gradient, never an uppercase label.
 *
 * @startingPoint section="Forms" subtitle="Primary, line, text and destructive actions" viewport="700x160"
 */
export interface ButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
  children?: React.ReactNode;
  /** primary = the commitment (one per screen region). line = every secondary action. text = tertiary/inline. destructive = confirmation only. */
  variant?: ButtonVariant;
  /** medium for form submits and page actions; small for row-level and toolbar actions. */
  size?: ButtonSize;
  /** Phosphor icon name without the prefix, e.g. "plus". Leads the label. */
  icon?: string | null;
  /** Only for "go somewhere" (arrow-up-right) or "open" (caret-down). */
  trailingIcon?: string | null;
  disabled?: boolean;
  /** Swaps the icon for a spinner and preserves the button's width. */
  loading?: boolean;
  fullWidth?: boolean;
  style?: React.CSSProperties;
}

export declare function Button(props: ButtonProps): React.JSX.Element;
