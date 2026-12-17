import * as React from 'react';

/**
 * Radio for one-of-many. When a radio sits inside a selectable card, the CARD
 * takes `ring-selected` AND the radio fills — both change, never just one.
 */
export interface RadioProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'style' | 'size'> {
  checked?: boolean;
  label?: string;
  /** Second line at 12/400. Promotes the label to weight 600. */
  description?: string;
  size?: 'small' | 'medium';
  error?: boolean;
  disabled?: boolean;
  style?: React.CSSProperties;
}

export declare function Radio(props: RadioProps): React.JSX.Element;
