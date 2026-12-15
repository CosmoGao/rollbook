import * as React from 'react';
import { clsx } from 'clsx';

export type BrandMarkProps = {
  size?: number;
  className?: string;
  decorative?: boolean;
  label?: string;
};

export function BrandMark({
  size = 36,
  className,
  decorative = true,
  label = 'Rollbook',
}: BrandMarkProps) {
  const clipId = React.useId();
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={clsx('brand-mark', className)}
      focusable="false"
      aria-hidden={decorative ? 'true' : undefined}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
    >
      <defs>
        <clipPath id={clipId}>
          <rect width="512" height="512" rx="112" />
        </clipPath>
      </defs>
      <rect width="512" height="512" rx="112" fill="#2563EB" />
      <rect x="0" y="0" width="196" height="512" fill="#1D4ED8" clipPath={`url(#${clipId})`} />
      <rect x="124" y="124" width="56" height="264" rx="18" fill="#DBEAFE" />
      <rect x="212" y="124" width="176" height="60" rx="18" fill="#FFFFFF" />
      <rect x="212" y="226" width="176" height="60" rx="18" fill="#FFFFFF" />
      <rect x="212" y="328" width="88" height="60" rx="18" fill="#FFFFFF" />
      <circle cx="358" cy="358" r="30" fill="#DBEAFE" />
    </svg>
  );
}
