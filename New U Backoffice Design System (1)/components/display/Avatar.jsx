import React from 'react';

const TINTS = [
  { bg: 'var(--nf-bg-info-surface)', fg: 'var(--nf-text-brand)' },
  { bg: 'var(--nf-bg-success-surface)', fg: 'var(--nf-green-600)' },
  { bg: 'var(--nf-bg-warning-surface)', fg: 'var(--nf-orange-700)' },
  { bg: 'var(--nf-purple-100)', fg: 'var(--nf-purple-700)' },
  { bg: 'var(--nf-bg-muted)', fg: 'var(--nf-neutral-600)' },
];

function initialsOf(name) {
  if (!name) return '';
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function tintFor(name) {
  if (!name) return TINTS[0];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 997;
  return TINTS[h % TINTS.length];
}

/** Initials on a tinted surface. Photos allowed, never required. */
export function Avatar({ name, src, size = 32, tone, style, ...rest }) {
  const tint = tone ? TINTS[['brand', 'success', 'warning', 'purple', 'neutral'].indexOf(tone)] || TINTS[0] : tintFor(name);
  const fontSize = size <= 24 ? 10 : size <= 32 ? 12 : 14;

  return (
    <span
      title={name}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: 'var(--nf-radius-full)',
        background: src ? 'var(--nf-bg-muted)' : tint.bg,
        overflow: 'hidden',
        fontFamily: 'var(--nf-font-sans)',
        fontWeight: 'var(--nf-weight-semibold)',
        fontSize,
        lineHeight: 'var(--nf-lh-default)',
        color: tint.fg,
        ...style,
      }}
      {...rest}
    >
      {src ? <img src={src} alt={name || ''} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initialsOf(name)}
    </span>
  );
}

/** Overlapping row. Overlap is -8 with a 2px canvas ring. */
export function AvatarStack({ people = [], max = 4, size = 32, style, ...rest }) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', ...style }} {...rest}>
      {shown.map((p, i) => (
        <Avatar
          key={(typeof p === 'string' ? p : p.name) + i}
          name={typeof p === 'string' ? p : p.name}
          src={typeof p === 'string' ? undefined : p.src}
          size={size}
          style={{ marginLeft: i === 0 ? 0 : -8, boxShadow: '0 0 0 2px var(--nf-bg-canvas)' }}
        />
      ))}
      {extra > 0 && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: size,
            height: size,
            marginLeft: -8,
            borderRadius: 'var(--nf-radius-full)',
            background: 'var(--nf-bg-muted)',
            boxShadow: '0 0 0 2px var(--nf-bg-canvas)',
            fontFamily: 'var(--nf-font-sans)',
            fontWeight: 'var(--nf-weight-semibold)',
            fontSize: size <= 32 ? 12 : 14,
            color: 'var(--nf-neutral-600)',
          }}
        >
          +{extra}
        </span>
      )}
    </span>
  );
}
