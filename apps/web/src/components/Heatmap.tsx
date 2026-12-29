import React from 'react';
import { tokens } from '@ckmos/design-tokens';
import type { HeatmapPoint } from '@ckmos/shared-types';

export interface HeatmapProps {
  title: string;
  label: string;
  points: HeatmapPoint[];
  emptyMessage?: string;
}

export function Heatmap({
  title,
  label,
  points,
  emptyMessage = 'No daily activity recorded yet. Submit class attendance sessions to populate the year heatmap.',
}: HeatmapProps) {
  return (
    <section className="ck-card col-12" aria-label={title}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <div className="ck-label">{label}</div>
        <h2 className="ck-card-title">{title}</h2>
      </div>

      {points.length === 0 ? (
        <p className="ck-card-context">{emptyMessage}</p>
      ) : (
        <>
          <div className="ck-heatmap-scroll" role="region" aria-label={`${title} grid`}>
            <div className="ck-heatmap-grid">
              {points.map((pt) => (
                <button
                  key={pt.date}
                  type="button"
                  className="ck-heatmap-cell"
                  title={pt.label}
                  aria-label={pt.label}
                  style={{ backgroundColor: tokens.heatmap[pt.level] }}
                />
              ))}
            </div>
          </div>

          <div className="ck-heatmap-legend">
            <span className="ck-meta">Scroll horizontally on narrow screens to view the full term.</span>
            <div className="ck-heatmap-scale" aria-hidden="true">
              <span>Low</span>
              {tokens.heatmap.map((hex) => (
                <span
                  key={hex}
                  style={{
                    display: 'inline-block',
                    width: 12,
                    height: 12,
                    borderRadius: 3,
                    backgroundColor: hex,
                  }}
                />
              ))}
              <span>High</span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
