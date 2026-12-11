import React, { useState, useEffect } from 'react';
import { Sparkles } from 'lucide-react';

interface BoutiqueImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  placeholderClassName?: string;
  fallbackLabel?: string;
  subLabel?: string;
  compact?: boolean;
}

export const BoutiqueImage: React.FC<BoutiqueImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  placeholderClassName = 'w-full h-full',
  fallbackLabel = 'KILNIE',
  subLabel,
  compact = false,
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${placeholderClassName} bg-gradient-to-br from-[#FFFCF7] via-[#F7DDE8]/45 to-[#DCEEFF]/45 flex flex-col items-center justify-center text-center ${
          compact ? 'p-2 gap-1' : 'p-5 gap-2.5'
        } select-none`}
      >
        <div
          className={`${
            compact ? 'w-7 h-7' : 'w-11 h-11'
          } rounded-full bg-white/85 border border-[#F2C6D8]/50 flex items-center justify-center text-[#85808A] shadow-xs`}
        >
          <Sparkles className={compact ? 'w-3.5 h-3.5 text-rose-400' : 'w-5 h-5 text-rose-400'} />
        </div>
        <span
          className={`font-serif tracking-[0.18em] uppercase text-[#34313A] ${
            compact ? 'text-[9px]' : 'text-xs'
          }`}
        >
          {fallbackLabel}
        </span>
        {subLabel && !compact && (
          <span className="text-[11px] text-[#85808A] max-w-[190px] leading-snug">
            {subLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
};
