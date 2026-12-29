import React from 'react';
import { segmentPalette } from '@ckmos/design-tokens';
import type { SegmentItem } from '@ckmos/shared-types';

export interface SegmentBarProps {
  title: string;
  label: string;
  items: SegmentItem[];
  emptyMessage?: string;
}

export function SegmentBar({
  title,
  label,
  items,
  emptyMessage = 'No fee collections recorded yet. Generate invoices and verify payments to populate this breakdown.',
}: SegmentBarProps) {
  const limited = items.slice(0, 5);
  const total = limited.reduce((acc, item) => acc + BigInt(item.valuePaise || '0'), 0n);

  return (
    <section className="ck-card col-12" aria-label={title}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <div className="ck-label">{label}</div>
        <h2 className="ck-card-title">{title}</h2>
      </div>

      {limited.length === 0 || total === 0n ? (
        <p className="ck-card-context">{emptyMessage}</p>
      ) : (
        <>
          <div className="ck-segment-track" role="img" aria-label={title}>
            {limited.map((item, idx) => {
              const val = BigInt(item.valuePaise || '0');
              const pct = Number((val * 10000n) / total) / 100;
              return (
                <div
                  key={item.id}
                  className="ck-segment-slice"
                  title={`${item.label}: ${item.displayValue} (${pct.toFixed(1)}%)`}
                  style={{
                    width: `${Math.max(pct, 0.5)}%`,
                    backgroundColor: segmentPalette[idx % segmentPalette.length],
                  }}
                />
              );
            })}
          </div>

          <div className="ck-segment-legend">
            {limited.map((item, idx) => (
              <div key={item.id} className="ck-segment-item">
                <span
                  className="ck-segment-dot"
                  style={{ backgroundColor: segmentPalette[idx % segmentPalette.length] }}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
                <strong>{item.displayValue}</strong>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
