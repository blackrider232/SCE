/* eslint-disable @next/next/no-img-element */
// Browser-compatible replacement for `next/image` in the static Vite SPA.

import type { ImgHTMLAttributes } from 'react';
import { withBasePath } from './base-path';

export interface ImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  fill?: boolean;
  priority?: boolean;
  unoptimized?: boolean;
  quality?: number;
}

export default function Image({
  src,
  alt,
  fill,
  priority: _priority,
  unoptimized: _unoptimized,
  quality: _quality,
  style,
  ...rest
}: ImageProps) {
  const resolved = typeof src === 'string' && src.startsWith('/') ? withBasePath(src) : src;
  const fillStyle = fill ? { position: 'absolute' as const, inset: 0, width: '100%', height: '100%', ...style } : style;
  return <img src={resolved} alt={alt} style={fillStyle} {...rest} />;
}
