import React, { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';

export function SettingsButton({ onClearData }) {
  const [open, setOpen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('pinguim_settings');
      if (raw) {
        const enabled = Boolean(JSON.parse(raw).reducedMotion);
        setReducedMotion(enabled);
        document.documentElement.dataset.reducedMotion = String(enabled);
      }
    } catch {}
  }, []);

  const clear = async () => {
    try {
      if (onClearData) await onClearData();
    } catch {}
    localStorage.removeItem('pinguim_accounts');
    localStorage.removeItem('pinguim_statistics');
    localStorage.removeItem('pinguim_settings');
    window.location.reload();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Abrir configurações"
        className="fixed right-5 top-5 z-50 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/50 text-gray-400 backdrop-blur-xl transition hover:border-white/20 hover:bg-white/[0.08] hover:text-white"
      >
        <Icon name="settings" className="size-4" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-5 backdrop-blur-md"
          onMouseDown={() => setOpen(false)}
        >
          <section
            className="w-full max-w-md rounded-3xl border border-white/10 bg-[#181125]/95 p-6 shadow-2xl"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="mb-6 flex items-center justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Zunder Apps</p>
                <h2 className="mt-1 text-xl font-semibold text-white">Configurações</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-2 text-gray-500 transition hover:bg-white/5 hover:text-white"
                aria-label="Fechar"
              >
                <Icon name="x" className="size-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-white/10 bg-white/[0.025] p-4">
                <div>
                  <p className="text-sm font-medium text-white">Reduzir animações</p>
                  <p className="mt-1 text-xs text-gray-500">Diminui efeitos visuais e movimento.</p>
                </div>
                <input
                  type="checkbox"
                  checked={reducedMotion}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setReducedMotion(enabled);
                    localStorage.setItem('pinguim_settings', JSON.stringify({ reducedMotion: enabled }));
                    document.documentElement.dataset.reducedMotion = enabled ? 'true' : 'false';
                  }}
                  className="size-4 accent-violet-500"
                />
              </label>
              <button
                type="button"
                onClick={clear}
                className="flex w-full items-center gap-3 rounded-2xl border border-red-500/10 bg-red-500/[0.04] p-4 text-left transition hover:bg-red-500/[0.08]"
              >
                <Icon name="trash" className="size-4 text-red-400" />
                <span>
                  <span className="block text-sm font-medium text-white">Limpar dados locais</span>
                  <span className="block text-xs text-gray-500">
                    Remove contas lembradas e estatísticas deste navegador.
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.025] p-4 text-left transition hover:bg-white/[0.06]"
              >
                <Icon name="rotate-ccw" className="size-4 text-gray-400" />
                <span>
                  <span className="block text-sm font-medium text-white">Recarregar aplicação</span>
                  <span className="block text-xs text-gray-500">
                    Reinicia a interface sem fechar a página.
                  </span>
                </span>
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
