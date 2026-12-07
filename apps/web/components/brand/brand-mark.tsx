import type { SVGProps } from 'react';

export function BrandMark({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={`brand-mark ${className ?? ''}`}
      {...props}
    >
      <rect width="48" height="48" rx="14" fill="#1f55e0" />
      <path d="M48 14v20a14 14 0 0 1-14 14H20C34 44 44 32 48 14Z" fill="#1846c4" />
      <path
        className="brand-smile"
        pathLength={1}
        d="M9 23c0 9 6.5 15.5 15 15.5S39 32 39 23"
        stroke="#ffffff"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <circle className="brand-dot" cx="18" cy="14.5" r="4.75" fill="#ffffff" />
      <circle className="brand-dot" cx="30" cy="14.5" r="4.75" fill="#ffa53a" />
    </svg>
  );
}
