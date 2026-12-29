import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
}

export function Button({
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`ck-btn ${variant === 'primary' ? 'ck-btn-primary' : 'ck-btn-secondary'} ${className}`.trim()}
      {...props}
    />
  );
}
