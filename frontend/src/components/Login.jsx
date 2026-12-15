import React, { useRef, useState } from 'react';
import { Avatar } from './Avatar.jsx';
import { Wordmark } from './Landing.jsx';
import { SettingsButton } from './SettingsButton.jsx';
import { Icon, LockIcon, TrashIcon, AlertTriangleIcon } from './icons.jsx';

export function Login({
  accounts,
  connecting,
  error,
  onLogin,
  onRestore,
  onRemoveAccount,
  onBack,
  onClearData,
}) {
  const [showForm, setShowForm] = useState(accounts.length === 0);
  const [selectedId, setSelectedId] = useState(null);
  const [credential, setCredential] = useState('');
  const [save, setSave] = useState(true);
  const inputRef = useRef(null);

  const selected = accounts.find((account) => account.id === selectedId) || null;
  const formVisible = accounts.length === 0 || showForm;

  const focusInput = () => {
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  return (
    <div className="zender-panel min-h-screen text-white">
      <SettingsButton onClearData={onClearData} />
      <div className="mx-auto w-full max-w-[510px] px-4 py-5 sm:px-6 sm:py-8">
        <header className="mb-4 flex items-center gap-3 pr-12">
          <button
            type="button"
            onClick={onBack}
            className="zender-wordmark"
            aria-label="Voltar ao início da Zunder Apps"
          >
            <Wordmark />
            <span>ZUNDER <strong>APPS</strong></span>
          </button>
          <span className="hidden border-l border-violet-300/20 pl-3 text-sm text-violet-200/70 sm:inline">
            Painel de clonagem
          </span>
        </header>

        <section className="zender-login p-4 sm:p-6">
          <div>
            <div className="zender-login-heading mb-4 flex items-start gap-3">
              <div className="zender-login-icon flex size-10 shrink-0 items-center justify-center">
                <LockIcon />
              </div>
              <div>
                <h2 className="text-xl font-semibold tracking-[-0.025em] text-white">Entrar no painel</h2>
                <p className="mt-1 text-sm leading-6 text-[var(--zender-muted)]">
                  Conecte sua conta do Discord.
                </p>
              </div>
            </div>

            {accounts.length > 0 && (
              <section className="mb-3" aria-labelledby="remembered-accounts-title">
                <h3 id="remembered-accounts-title" className="text-sm font-semibold text-white">
                  Contas neste navegador
                </h3>
                <ul className="mt-2 space-y-2">
                  {accounts.map((account) => {
                    const active = account.id === selected?.id;
                    return (
                      <li
                        key={account.id}
                        className={`flex items-center gap-1 rounded-xl border p-1 ${
                          active
                            ? 'border-violet-400/60 bg-violet-500/15'
                            : 'border-white/10 bg-white/[0.025]'
                        }`}
                      >
                        <button
                          type="button"
                          aria-pressed={active}
                          disabled={connecting}
                          onClick={() => {
                            setShowForm(false);
                            setSelectedId(account.id);
                            onRestore(account);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left hover:bg-white/5"
                        >
                          <Avatar
                            profile={account}
                            className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-violet-500/20 font-semibold text-violet-200"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-white">{account.name}</span>
                            <span className="block truncate text-xs text-violet-200/70">@{account.username}</span>
                          </span>
                          {active ? (
                            <Icon name="check" className="size-4 shrink-0 text-violet-300" />
                          ) : (
                            <Icon name="chevron-right" className="size-4 shrink-0 text-violet-200/60" />
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remover ${account.name} da lista`}
                          title="Remover do navegador"
                          disabled={connecting}
                          onClick={() => {
                            onRemoveAccount(account);
                            if (selectedId === account.id) {
                              setSelectedId(null);
                              setShowForm(true);
                            }
                          }}
                          className="grid size-10 shrink-0 place-items-center rounded-lg text-violet-200/70 hover:bg-red-500/10 hover:text-red-300"
                        >
                          <TrashIcon />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {accounts.length > 0 && !showForm && (
              <button
                type="button"
                disabled={connecting}
                className="zd-auth-link"
                onClick={() => {
                  setSelectedId(null);
                  setShowForm(true);
                  focusInput();
                }}
              >
                {connecting ? 'Reconectando…' : '+ Conectar outra conta'}
              </button>
            )}

            {formVisible && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (credential.trim()) onLogin(credential, save);
                }}
                className="mt-3"
              >
                <div className="mb-4 space-y-2">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="discord-credential" className="text-sm font-medium text-gray-200">
                      {selected
                        ? `Reconectar como @${selected.username}`
                        : accounts.length
                          ? 'Conectar outra conta'
                          : 'Conecte sua conta'}
                    </label>
                    {selected && (
                      <button
                        type="button"
                        onClick={() => setSelectedId(null)}
                        disabled={connecting}
                        className="text-xs font-medium text-violet-300 hover:underline"
                      >
                        Usar outra conta
                      </button>
                    )}
                  </div>
                  <p id="discord-credential-help" className="text-xs leading-5 text-violet-200/70">
                    {connecting && selected
                      ? 'Conectando à conta selecionada…'
                      : selected
                        ? 'Insira a credencial se o navegador não puder reconectar.'
                        : 'Use uma credencial autorizada para acessar o painel de clonagem.'}
                  </p>
                  <input
                    ref={inputRef}
                    id="discord-credential"
                    aria-describedby="discord-credential-help"
                    type="password"
                    value={credential}
                    disabled={connecting}
                    onChange={(event) => setCredential(event.target.value)}
                    placeholder="Insira sua credencial de acesso..."
                    className="w-full rounded-xl border border-violet-300/20 bg-black/50 px-3 py-2.5 text-sm text-white placeholder:text-violet-200/55 transition-colors focus:border-violet-400"
                  />
                </div>
                <label className="zender-remember mb-4">
                  <span className="zender-remember-icon" aria-hidden="true">
                    <LockIcon />
                  </span>
                  <span>
                    <strong id="remember-login-title">Salvar login neste navegador</strong>
                    <small id="remember-login-description">
                      Reconecte com um clique enquanto a credencial for válida.
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    aria-labelledby="remember-login-title"
                    aria-describedby="remember-login-description"
                    checked={save}
                    disabled={connecting}
                    onChange={(event) => setSave(event.target.checked)}
                  />
                </label>
                <button
                  type="submit"
                  disabled={connecting || !credential.trim()}
                  className="zender-button w-full justify-center disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {connecting ? 'Conectando…' : selected ? 'Reconectar' : 'Conectar'}
                </button>
              </form>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 p-3 rounded-xl text-sm animate-slide-in bg-red-500/10 border border-red-500/20 text-red-400"
              >
                {error}
              </div>
            )}

            <div className="mt-3 border-t border-white/10 pt-3">
              <p className="text-xs text-center flex items-center justify-center gap-1.5 text-gray-400">
                <span className="text-gray-600"><AlertTriangleIcon /></span>
                <span>Use apenas credenciais autorizadas. Nunca compartilhe suas credenciais com terceiros.</span>
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
