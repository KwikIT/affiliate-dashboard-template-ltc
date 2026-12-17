import * as React from 'react';

/**
 * Identity mark. Initials on a tinted surface is the DEFAULT in this system —
 * the Figma file uses it in the header rather than a photo.
 * Tint is derived from the name so a person keeps the same colour everywhere.
 */
export interface AvatarProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'style'> {
  /** Used for initials, the tint hash and the tooltip. */
  name?: string;
  /** Optional photo. Replaces the initials, keeps the shape. */
  src?: string;
  /** 24 / 32 / 40 are the system sizes. */
  size?: number;
  /** Force a tint instead of hashing from the name. */
  tone?: 'brand' | 'success' | 'warning' | 'purple' | 'neutral';
  style?: React.CSSProperties;
}

export interface AvatarStackProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'style'> {
  /** Names, or {name, src} pairs. */
  people?: Array<string | { name: string; src?: string }>;
  /** Extras collapse into a "+N" chip. */
  max?: number;
  size?: number;
  style?: React.CSSProperties;
}

export declare function Avatar(props: AvatarProps): React.JSX.Element;
export declare function AvatarStack(props: AvatarStackProps): React.JSX.Element;
