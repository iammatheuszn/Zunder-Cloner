import React, { useId, useState } from 'react';

export function canManageGuild(guild) {
  if (guild.owner) return true;
  try {
    const permissions = BigInt(guild.permissions || '0');
    return (permissions & 8n) !== 0n || (permissions & 32n) !== 0n;
  } catch {
    return false;
  }
}

function guildImage(guild) {
  if (guild.icon) {
    return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`;
  }
  return 'https://cdn.discordapp.com/embed/avatars/0.png';
}

export function ServerPicker({
  label,
  description,
  icon,
  guilds,
  value,
  onChange,
  filter,
  placeholder,
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const id = useId();
  const selected = guilds.find((guild) => guild.id === value) || null;
  const available = guilds.filter((guild) => !filter || filter(guild));
  const filtered = available.filter((guild) => guild.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div
      data-server-picker
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false);
      }}
      className={`relative ${open ? 'z-[70]' : 'z-0'}`}
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <span className="text-gray-500">{icon}</span>
            {label}
          </div>
          <p className="mt-1 text-[11px] text-gray-600">{description}</p>
        </div>
        <span className="rounded-full border border-white/10 bg-white/[0.025] px-2 py-1 text-[9px] font-medium uppercase tracking-[0.12em] text-gray-600">
          {available.length} {available.length === 1 ? 'servidor' : 'servidores'}
        </span>
      </div>

      <button
        type="button"
        data-server-trigger
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-black/50 px-3.5 py-3 text-left transition hover:border-white/20 hover:bg-white/[0.025]"
      >
        {selected ? (
          <img
            src={guildImage(selected)}
            alt=""
            className="size-9 rounded-xl border border-white/10 object-cover"
          />
        ) : (
          <div className="flex size-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-gray-600">
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className={`truncate text-sm font-medium ${selected ? 'text-white' : 'text-gray-500'}`}>
            {selected?.name || placeholder}
          </p>
          <p className="mt-0.5 text-[10px] text-gray-700">
            {selected
              ? (selected.owner ? 'Proprietário' : 'Servidor conectado')
              : 'Clique para selecionar'}
          </p>
        </div>
        <span className={`text-gray-600 transition-transform ${open ? 'rotate-180' : ''}`}>⌄</span>
      </button>

      {open && (
        <div
          data-server-list
          id={id}
          className="absolute left-0 right-0 z-[100] mt-2 overflow-hidden rounded-2xl border border-white/10 bg-[#191127] p-2 shadow-[0_25px_80px_rgba(0,0,0,.65)]"
        >
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 bg-black/50 px-3 py-2.5">
            <span className="text-gray-600">⌕</span>
            <input
              autoFocus={window.matchMedia('(hover: hover) and (pointer: fine)').matches}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label={label}
              placeholder="Pesquisar servidor..."
              className="min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-gray-500 sm:text-xs"
            />
            <span className="text-[9px] text-gray-700">{filtered.length}</span>
          </div>
          <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
            {filtered.length === 0 ? (
              <div className="px-3 py-8 text-center">
                <p className="text-xs font-medium text-gray-500">Nenhum servidor encontrado</p>
                <p className="mt-1 text-[10px] text-gray-700">Tente pesquisar por outro nome.</p>
              </div>
            ) : (
              filtered.map((guild) => (
                <button
                  type="button"
                  key={guild.id}
                  onClick={() => {
                    onChange(guild.id);
                    setOpen(false);
                    setSearch('');
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition ${
                    guild.id === value ? 'bg-white/[0.08]' : 'hover:bg-white/[0.045]'
                  }`}
                >
                  <img
                    src={guildImage(guild)}
                    alt=""
                    className="size-9 rounded-xl border border-white/10 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-gray-200">{guild.name}</p>
                    <p className="mt-0.5 text-[9px] text-gray-600">
                      {guild.owner
                        ? 'Proprietário'
                        : canManageGuild(guild)
                          ? 'Permissão de gerenciamento'
                          : 'Acesso'}
                    </p>
                  </div>
                  {guild.id === value && <span className="text-xs text-white">✓</span>}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
