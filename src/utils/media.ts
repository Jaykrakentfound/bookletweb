import type React from 'react';
import type { VideoSourceType } from '../types/booklet';

/**
 * Extracts a YouTube video ID from standard watch, short, shorts, or embed URLs.
 */
export function parseYouTubeId(url: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtube\.com\/watch\?.+&v=)([a-zA-Z0-9_-]{11})/,
    /youtu\.be\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/live\/([a-zA-Z0-9_-]{11})/,
  ];

  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}

export function detectVideoSource(url?: string): VideoSourceType {
  if (!url || !url.trim()) return 'none';
  if (parseYouTubeId(url)) return 'youtube';
  return 'mp4';
}

export function getYouTubeEmbedUrl(url?: string): string | null {
  if (!url) return null;
  const id = parseYouTubeId(url);
  if (!id) return null;
  return `https://www.youtube.com/embed/${id}?enablejsapi=1&rel=0&modestbranding=1`;
}

export function resolveMediaUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (/^(?:https?:|blob:|data:|\/\/)/i.test(trimmed)) {
    return trimmed;
  }

  const rawBase = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
    ? import.meta.env.BASE_URL
    : '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  if (trimmed.startsWith('/')) {
    if (base === './') {
      return `./${trimmed.slice(1)}`;
    }
    if (base !== '/' && !trimmed.startsWith(base)) {
      return `${base}${trimmed.slice(1)}`;
    }
  }
  return trimmed;
}

/**
 * Prevents StPageFlip from capturing pointer/mouse/touch events inside
 * interactive page elements (video controls, scrubbers, quiz buttons, inputs).
 */
export const interactiveZoneHandlers = {
  onMouseDown: (e: React.MouseEvent) => e.stopPropagation(),
  onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
  onTouchStart: (e: React.TouchEvent) => e.stopPropagation(),
  onClick: (e: React.MouseEvent) => e.stopPropagation(),
};
