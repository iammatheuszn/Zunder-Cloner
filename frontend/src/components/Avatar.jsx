import React, { useState } from 'react';

export function avatarUrl(profile) {
  const numeric = /^\d{1,20}$/.test(profile.id);
  const discriminator = Number(profile.discriminator);
  let fallbackIndex = 0;
  if (discriminator > 0) {
    fallbackIndex = discriminator % 5;
  } else if (numeric) {
    try {
      fallbackIndex = Number((BigInt(profile.id) >> 22n) % 6n);
    } catch {
      fallbackIndex = 0;
    }
  }
  const fallback = `https://cdn.discordapp.com/embed/avatars/${fallbackIndex}.png`;
  if (
    numeric
    && profile.avatar
    && /^(?:a_)?[a-f0-9]{32}$/i.test(profile.avatar)
  ) {
    return `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.webp?size=128`;
  }
  return fallback;
}

export function Avatar({ profile, className }) {
  const [failed, setFailed] = useState([]);
  const src = avatarUrl(profile);
  const showLetter = failed.includes(src);

  return (
    <span className={className} aria-hidden="true">
      {showLetter ? (
        <span>{String(profile.name || profile.username || '?').trim().slice(0, 1).toLocaleUpperCase('pt-BR')}</span>
      ) : (
        <img
          src={src}
          alt=""
          width={56}
          height={56}
          className="size-full object-cover"
          referrerPolicy="no-referrer"
          onError={() => setFailed((current) => [...current, src])}
        />
      )}
    </span>
  );
}
