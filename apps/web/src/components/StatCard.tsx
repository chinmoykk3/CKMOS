import React from 'react';

export type StatCardVariant = 'white' | 'dark' | 'mint' | 'yellow';

export interface StatCardProps {
  label: string;
  value: string;
  context: string;
  variant?: StatCardVariant;
  size?: 'hero' | 'default';
  className?: string;
}

export function StatCard({
  label,
  value,
  context,
  variant = 'white',
  size = 'default',
  className = '',
}: StatCardProps) {
  const variantClass = variant === 'white' ? '' : `ck-card-${variant}`;
  const isHero = size === 'hero';
  return (
    <section
      className={`ck-card ${isHero ? 'ck-card-hero' : ''} ${variantClass} ${className}`.trim()}
      aria-label={label}
    >
      <div className="ck-label">{label}</div>
      <div className={`ck-key-number ${isHero ? 'ck-key-number-hero' : ''}`.trim()}>
        {value}
      </div>
      <p className="ck-card-context">{context}</p>
    </section>
  );
}
