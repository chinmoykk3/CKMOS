'use client';

import React, { useMemo } from 'react';

const SIZE = 21;

function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function isFinderCell(r: number, c: number): boolean | null {
  const corners = [
    [0, 0],
    [0, SIZE - 7],
    [SIZE - 7, 0],
  ];
  for (const [sr, sc] of corners) {
    const dr = r - sr;
    const dc = c - sc;
    if (dr >= 0 && dr < 7 && dc >= 0 && dc < 7) {
      const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const core = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      return border || core;
    }
    if (dr >= -1 && dr <= 7 && dc >= -1 && dc <= 7) {
      return false; // quiet separator around finder
    }
  }
  return null;
}

/**
 * Deterministic, zero-dependency SVG verification badge matrix seeded by card metadata.
 * Always paired with the printed card number and public /id-cards/verify URL.
 */
export function IdCardMatrix({ value, size = 64 }: { value: string; size?: number }) {
  const cells = useMemo(() => {
    const grid: Array<{ r: number; c: number }> = [];
    let state = fnv1a(value);
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const finder = isFinderCell(r, c);
        if (finder !== null) {
          if (finder) grid.push({ r, c });
          continue;
        }
        // Xorshift32 deterministic module bit
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        if ((state >>> 0) % 2 === 0) {
          grid.push({ r, c });
        }
      }
    }
    return grid;
  }, [value]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label={`Verification matrix for ${value}`}
      style={{
        display: 'block',
        background: '#FFFFFF',
        border: '1px solid #171918',
        borderRadius: 6,
        padding: 3,
        boxSizing: 'content-box',
      }}
    >
      {cells.map((pt) => (
        <rect
          key={`${pt.r}-${pt.c}`}
          x={pt.c}
          y={pt.r}
          width={1}
          height={1}
          fill="#171918"
        />
      ))}
    </svg>
  );
}
