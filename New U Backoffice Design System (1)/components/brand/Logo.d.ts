import * as React from 'react';

/**
 * The New U Life logo lockup.
 *
 * Clearspace: the height of the "E" in LIFE on all sides (half the U's height).
 * For `variant="mark"`, the width of the U's stem.
 *
 * Never: recolour outside brand blue / black / white, mix the wordmark with a
 * separate U, skew, rotate, outline, add effects, place it in a bounding shape,
 * rescale its elements relative to each other, or render it in any grey.
 */
export interface LogoProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'style' | 'src' | 'alt' | 'height' | 'color'> {
  /** full = the lockup. mark = the U alone (collapsed nav, favicon, avatars). markR = the U with the registered mark. */
  variant?: 'full' | 'mark' | 'markR';
  /** 24 in the sidebar brand row. Never below 16. */
  height?: number;
  color?: 'brand' | 'black' | 'white';
  /** Prefix when the consuming page is not at the project root, e.g. "../../". */
  basePath?: string;
  style?: React.CSSProperties;
}

export declare function Logo(props: LogoProps): React.JSX.Element;
