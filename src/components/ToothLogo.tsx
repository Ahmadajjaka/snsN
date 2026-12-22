interface ToothLogoProps {
  size?: number;
  variant?: 'navy' | 'gold' | 'white';
  className?: string;
}

export function ToothMark({ size = 36, variant = 'gold', className = '' }: ToothLogoProps) {
  const primary = variant === 'white' ? '#FFFFFF' : variant === 'navy' ? '#0F2A5C' : '#C7A76C';
  const stroke = variant === 'white' ? '#FFFFFF' : variant === 'navy' ? '#0F2A5C' : '#A98443';
  const sparkle = variant === 'navy' ? '#C7A76C' : '#F1D891';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 240"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M100 22C78 4 40 6 28 40C18 70 36 100 40 130C44 165 42 215 58 228C72 238 80 200 88 172C92 158 108 158 112 172C120 200 128 238 142 228C158 215 156 165 160 130C164 100 182 70 172 40C160 6 122 4 100 22Z"
        fill={variant === 'gold' ? 'url(#dmGoldFill)' : primary}
        stroke={stroke}
        strokeWidth="9"
        strokeLinejoin="round"
      />
      {variant !== 'navy' && (
        <path
          d="M62 66C70 50 92 48 102 58"
          stroke={variant === 'white' ? 'rgba(15,42,92,0.28)' : 'rgba(255,255,255,0.65)'}
          strokeWidth="6"
          strokeLinecap="round"
        />
      )}
      <path
        d="M168 20C170 29 173 32 182 34C173 36 170 39 168 48C166 39 163 36 154 34C163 32 166 29 168 20Z"
        fill={sparkle}
      />
      <defs>
        <linearGradient id="dmGoldFill" x1="25" y1="15" x2="175" y2="230" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E9D095" />
          <stop offset="50%" stopColor="#C7A76C" />
          <stop offset="100%" stopColor="#9C7838" />
        </linearGradient>
      </defs>
    </svg>
  );
}
