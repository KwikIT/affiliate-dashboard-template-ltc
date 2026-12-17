import * as React from 'react';

/**
 * Toggle switch. 36x20 track / 16px knob (medium), 28x16 / 12px (small).
 *
 * Toggles apply immediately and need no Save button. If a change must be
 * confirmed, use a Checkbox and a Button instead.
 */
export interface ToggleProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'style' | 'size'> {
  checked?: boolean;
  label?: string;
  size?: 'small' | 'medium';
  disabled?: boolean;
  style?: React.CSSProperties;
}

export declare function Toggle(props: ToggleProps): React.JSX.Element;
