import { useEffect, useState } from "react";
import { FALLBACK_FOOD_IMAGE } from "./foodImages";

export default function FoodImage({
  src, alt, className = "", eager = false, position = "center",
}: {
  src: string; alt: string; className?: string; eager?: boolean; position?: string;
}) {
  const [currentSrc, setCurrentSrc] = useState(src);

  useEffect(() => setCurrentSrc(src), [src]);

  return (
    <img
      src={currentSrc}
      alt={alt}
      className={`food-photo ${className}`}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      style={{ objectPosition: position }}
      onError={() => {
        if (currentSrc !== FALLBACK_FOOD_IMAGE) setCurrentSrc(FALLBACK_FOOD_IMAGE);
      }}
    />
  );
}
