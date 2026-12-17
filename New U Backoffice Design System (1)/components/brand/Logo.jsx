import React from 'react';

const SRC = {
  full: 'assets/newulife-logo.svg',
  mark: 'assets/newulife-logomark-plain.svg',
  markR: 'assets/newulife-logomark.svg',
};

/**
 * The New U Life lockup: "new" + a bold central U + "LIFE", locked.
 * Three colours only — brand blue (the file as-is), black, or white.
 * Never retype it, never recompose it, never grey.
 */
export function Logo({
  variant = 'full',
  height = 24,
  color = 'brand',
  basePath = '',
  style,
  ...rest
}) {
  const filter =
    color === 'white' ? 'brightness(0) invert(1)' :
    color === 'black' ? 'brightness(0)' : undefined;

  return (
    <img
      src={basePath + (SRC[variant] || SRC.full)}
      alt="New U Life"
      style={{ display: 'block', height, width: 'auto', filter, ...style }}
      {...rest}
    />
  );
}
