import React from 'react';

export type StatCardVariant = 'white' | 'dark' | 'mint' | 'yellow';

export interface StatCardProps {
  label: string;
  value: string;
  context: string;
  variant?: StatCardVariant;
  className?: string;
}

export function StatCard({
  label,
  value,
  context,
  variant = 'white',
  className = '',
}: StatCardProps) {
  const variantClass = variant === 'white' ? '' : `ck-card-${variant}`;
  return (
    <section className={`ck-card ${variantClass} ${className}`.trim()} aria-label={label}>
      <div className="ck-label">{label}</div>
      <div className="ck-key-number">{value}</div>
      <p className="ck-card-context">{context}</p>
    </section>
  );
}
