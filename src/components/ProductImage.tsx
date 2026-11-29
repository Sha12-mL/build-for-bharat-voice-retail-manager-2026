import React, { useState } from 'react';

interface ProductImageProps {
  src?: string;
  alt: string;
  fallbackIcon?: string;
  className?: string;
  iconSize?: string;
}

export const ProductImage: React.FC<ProductImageProps> = ({
  src,
  alt,
  fallbackIcon = 'shopping_basket',
  className = 'w-14 h-14 rounded-lg',
  iconSize = 'text-[24px]',
}) => {
  const [failedSrc, setFailedSrc] = useState<string | undefined>(undefined);
  const failed = Boolean(src && failedSrc === src);

  if (!src || failed) {
    return (
      <div
        className={`${className} bg-gradient-to-br from-[#ffdbcf]/70 via-[#eceef0] to-[#d8e3fb]/60 flex items-center justify-center text-[#a43700] flex-shrink-0`}
        role="img"
        aria-label={alt}
      >
        <span className={`material-symbols-outlined ${iconSize}`}>{fallbackIcon}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={`${className} object-cover flex-shrink-0 bg-[#e6e8ea]`}
    />
  );
};
