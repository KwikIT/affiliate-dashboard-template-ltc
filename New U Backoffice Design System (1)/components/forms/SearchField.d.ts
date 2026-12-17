import * as React from 'react';

/**
 * The app header's search field. Chrome, not a form control:
 * height 36, radius 4, `bg-subtle` fill, gap 12, placeholder at weight 600.
 *
 * Never substitute the 40px radius-8 form Input here.
 */
export interface SearchFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'style'> {
  /** Figma draws this at 448. Shrinks on narrow viewports. */
  width?: number | string;
  placeholder?: string;
  style?: React.CSSProperties;
}

export declare function SearchField(props: SearchFieldProps): React.JSX.Element;
