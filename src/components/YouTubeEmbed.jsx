import React, { useState } from 'react';
import { Play } from 'lucide-react';

/**
 * YouTube video that loads only when tapped: shows the thumbnail with a play
 * button, then swaps in the player (youtube-nocookie, autoplay). Saves data
 * and keeps the feed fast; nothing is loaded from YouTube until you press play
 * except the thumbnail image.
 */
export function YouTubeEmbed({ videoId, title = 'Video', className = '' }) {
  const [playing, setPlaying] = useState(false);
  const [thumb, setThumb] = useState(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`);

  return (
    <div className={`relative rounded-xl overflow-hidden aspect-video border border-neutral-800 bg-neutral-900 ${className}`}>
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
          title={title}
          className="absolute inset-0 w-full h-full"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setPlaying(true);
          }}
          aria-label={`Play video: ${title}`}
          className="group absolute inset-0 w-full h-full"
        >
          <img
            src={thumb}
            alt=""
            loading="lazy"
            onError={() => setThumb(`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`)}
            className="absolute inset-0 w-full h-full object-cover opacity-85 group-hover:opacity-100 transition"
          />
          <span className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="h-12 w-12 rounded-full bg-black/70 backdrop-blur border border-white/20 flex items-center justify-center text-white group-hover:scale-105 group-hover:bg-black/80 transition">
              <Play size={20} className="ml-0.5" fill="currentColor" />
            </span>
          </span>
        </button>
      )}
    </div>
  );
}
