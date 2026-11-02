import { useState } from 'react';

/** Cover image with a quiet paper placeholder while loading or on failure. */
export function ComicCover({ src, title }: { src?: string; title: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="cover">
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="cover-fallback">{title}</span>
      )}
    </span>
  );
}
