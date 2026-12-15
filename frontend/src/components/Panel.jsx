import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { api, downloadBlob } from '../lib/api.js';
import { Avatar } from './Avatar.jsx';
import { ServerPicker, canManageGuild } from './ServerPicker.jsx';
import {
  Icon,
  AlertTriangleIcon,
  DestinationIcon,
  FolderIcon,
  GridIcon,
  HashLinesIcon,
  ShieldIcon,
  TagIcon,
  TrashIcon,
  ZapIcon,
} from './icons.jsx';
import { Wordmark } from './Landing.jsx';

const NAV_GROUPS = [
  {
    label: 'Área de trabalho',
    items: [
      { id: 'overview', label: 'Visão geral', icon: 'layout-dashboard' },
      { id: 'tools', label: 'Clonar Servidor', icon: 'folder-kanban' },
      { id: 'activity', label: 'Atividade', icon: 'activity' },
      { id: 'website', label: 'Clonar site', icon: 'globe' },
      { id: 'emoji', label: 'Clonar Emoji', icon: 'face-slightly-smiling' },
      { id: 'project', label: 'Clonar Projeto', icon: 'image' },
    ],
  },
  {
    label: 'Preferências',
    items: [
      { id: 'account', label: 'Minha conta', icon: 'user-round' },
      { id: 'appearance', label: 'Aparência', icon: 'palette' },
      { id: 'guide', label: 'Orientações de uso', icon: 'book-open' },
    ],
  },
];

const THEMES = [
  { value: 'violeta', label: 'Violeta', description: 'Roxo vivo com fundo escuro.' },
  { value: 'ametista', label: 'Ametista', description: 'Lilás suave e tons de ameixa.' },
  { value: 'obsidiana', label: 'Obsidiana', description: 'Fundo quase preto com detalhes roxos.' },
];

const STATUS_LABELS = {
  info: 'Informação',
  success: 'Sucesso',
  error: 'Erro',
  warning: 'Aviso',
};

const STATUS_ICONS = {
  info: 'info',
  success: 'circle-check',
  error: 'circle-x',
  warning: 'triangle-alert',
};

function StatusPill({ children }) {
  return <span className="zd-status"><span aria-hidden="true" />{children}</span>;
}

function guildIcon(guild, size = 512) {
  if (!guild?.icon) return null;
  return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.webp?size=${size}`;
}

function guildBanner(guild, size = 1024) {
  if (!guild?.banner) return null;
  return `https://cdn.discordapp.com/banners/${guild.id}/${guild.banner}.webp?size=${size}`;
}

function formatDate(date) {
  return new Date(date).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function formatLongDate(date) {
  return new Date(date).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' });
}

function ToolOption({ checked, onChange, label, description, icon, disabled = false }) {
  const id = React.useId();
  return (
    <label className={disabled ? 'zd-tool-option opacity-50 !cursor-not-allowed' : 'zd-tool-option'}>
      <span className="zd-tool-option-icon" aria-hidden="true">{icon}</span>
      <span className="zd-tool-option-text">
        <strong>{label}</strong>
        <small id={id}>{description}</small>
      </span>
      <input
        type="checkbox"
        aria-label={label}
        aria-describedby={id}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

function ActivityLogs({ logs }) {
  if (!logs?.length) return <p className="zd-empty">Nenhum registro nesta visualização.</p>;
  return (
    <ul className="zd-activity-list">
      {logs.map((log, index) => (
        <li key={`${log.timestamp}-${index}`}>
          <span className="zd-event-icon" data-type={log.type} aria-hidden="true">
            <Icon name={STATUS_ICONS[log.type] || 'info'} size={16} />
          </span>
          <div>
            <strong>{log.message}</strong>
            <small>{log.context} · {STATUS_LABELS[log.type] || 'Informação'}</small>
          </div>
          <time>{log.timestamp}</time>
        </li>
      ))}
    </ul>
  );
}

function TemplateActions({ entry }) {
  const link = entry.templateCode ? `https://discord.new/${entry.templateCode}` : null;
  const [message, setMessage] = useState('');
  if (!link) {
    return (
      <p className="zd-muted" role="status">
        {entry.templateStatus || 'Modelo indisponível para esta cópia.'}
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        className="zd-secondary"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setMessage('Link copiado.');
          } catch {
            setMessage('Abra o modelo para copiar o link pela barra de endereço.');
          }
        }}
      >
        Copiar link do modelo
      </button>
      <a className="zd-link" href={link} target="_blank" rel="noreferrer">Abrir modelo ↗</a>
      {message && <span className="zd-muted" role="status">{message}</span>}
    </div>
  );
}

function Sidebar({ brand, children, drawerRef, closeDrawer, onDrawerClose }) {
  return (
    <>
      <div className="zd-sidebar-rail">
        <aside className="zd-sidebar" aria-label="Menu do painel">
          {brand()}
          {children}
        </aside>
      </div>
      <dialog
        ref={drawerRef}
        className="zd-sidebar-dialog"
        aria-label="Menu do painel"
        onClose={onDrawerClose}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left
            || event.clientX >= rect.right
            || event.clientY < rect.top
            || event.clientY >= rect.bottom
          ) {
            closeDrawer();
          }
        }}
      >
        <div className="zd-drawer-header">
          <button type="button" className="zd-drawer-close" aria-label="Fechar menu" onClick={closeDrawer}>
            <Icon name="x" size={19} />
          </button>
          {brand(closeDrawer)}
        </div>
        {children}
      </dialog>
    </>
  );
}

function SidebarNav({ view, onSelect }) {
  return (
    <nav className="zd-nav" aria-label="Seções do painel">
      {NAV_GROUPS.map((group) => (
        <div className="zd-nav-group" key={group.label}>
          <p>{group.label}</p>
          {group.items.map((item) => (
            <button
              type="button"
              key={item.id}
              tabIndex={0}
              aria-current={view === item.id ? 'page' : undefined}
              aria-label={item.label}
              title={item.label}
              onClick={() => onSelect(item.id)}
            >
              <span className="zd-nav-icon" aria-hidden="true">
                <Icon name={item.icon} size={17} />
              </span>
              <span className="zd-nav-label">{item.label}</span>
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}

function Overview({
  profile,
  guilds,
  history,
  metrics,
  draft,
  run,
  onNavigate,
}) {
  const headingRef = useRef(null);
  const metricsCards = [
    {
      label: 'Servidores disponíveis',
      value: metrics.connected,
      detail: `${metrics.managed} com gerenciamento`,
      icon: 'server',
      tone: 'purple',
    },
    {
      label: 'Clonagens registradas',
      value: history.length,
      detail: 'Histórico desta conta no navegador',
      icon: 'clipboard-check',
      tone: 'mint',
    },
  ];

  return (
    <>
      <section className="zd-hero">
        <div className="zd-hero-copy">
          <StatusPill>Discord conectado</StatusPill>
          <h1 ref={headingRef} tabIndex={-1}>
            Olá, <span>{profile.name}</span>
          </h1>
          <button type="button" className="zd-primary" onClick={() => onNavigate('tools')}>
            {draft.origin || draft.destination ? 'Revisar clonagem' : 'Clonar servidor'}{' '}
            <Icon name="arrow-right" size={17} />
          </button>
        </div>
        {(draft.origin || draft.destination) && (
          <section className="zd-flow" aria-labelledby="zd-flow-title">
            <h2 id="zd-flow-title">
              <Icon name="git-pull-request-arrow" size={17} /> Servidores selecionados
            </h2>
            <div className="zd-flow-path">
              <div className="zd-flow-node" data-configured={Boolean(draft.origin)}>
                <span className="zd-flow-icon" aria-hidden="true"><Icon name="server" size={19} /></span>
                <dl>
                  <dt>Origem</dt>
                  <dd>{draft.origin || 'A definir'}</dd>
                </dl>
              </div>
              <div className="zd-flow-arrow" aria-hidden="true"><Icon name="arrow-right" size={17} /></div>
              <div className="zd-flow-node" data-configured={Boolean(draft.destination)}>
                <span className="zd-flow-icon" aria-hidden="true"><Icon name="target" size={19} /></span>
                <dl>
                  <dt>Destino</dt>
                  <dd>{draft.destination || 'A definir'}</dd>
                </dl>
              </div>
            </div>
          </section>
        )}
      </section>

      <section className="zd-section" aria-labelledby="zd-exports-title">
        <h2 id="zd-exports-title">Exportar em ZIP</h2>
        <div className="zd-export-grid">
          {[
            { id: 'emoji', label: 'Emojis', hint: 'PNG e GIF do servidor', icon: 'face-slightly-smiling' },
            { id: 'project', label: 'Logo e banner', hint: 'Imagens do servidor', icon: 'image' },
            { id: 'website', label: 'Página web', hint: 'HTML e arquivos públicos', icon: 'globe' },
          ].map((item) => (
            <button
              type="button"
              className="zd-card zd-export-shortcut"
              onClick={() => onNavigate(item.id)}
              key={item.id}
            >
              <span className="zd-tool-option-icon" aria-hidden="true">
                <Icon name={item.icon} size={18} />
              </span>
              <span>
                <strong>{item.label}</strong>
                <small>{item.hint}</small>
              </span>
              <Icon name="arrow-right" size={16} />
            </button>
          ))}
        </div>
      </section>

      <section className="zd-section" aria-labelledby="zd-metrics-title">
        <h2 id="zd-metrics-title">Resumo do painel</h2>
        <div className="zd-metrics">
          {metricsCards.map((card) => (
            <article className="zd-card zd-metric" data-tone={card.tone} key={card.label}>
              <h3>{card.label}</h3>
              <span className="zd-metric-icon" aria-hidden="true"><Icon name={card.icon} size={20} /></span>
              <strong>{card.value.toLocaleString('pt-BR')}</strong>
              <small>{card.detail}</small>
            </article>
          ))}
        </div>
      </section>

      <section className="zd-card zd-section-card zd-recent mt-4">
        <div className="zd-card-header">
          <h2><Icon name="activity" size={17} /> Clonagens recentes</h2>
          <button type="button" className="zd-link" onClick={() => onNavigate('activity')}>
            Ver histórico <Icon name="arrow-right" size={14} />
          </button>
        </div>
        {run.active && (
          <div className="mb-3 rounded-lg border border-white/10 p-3" role="status">
            <p className="zd-muted">
              {run.status || 'Clonagem em andamento'} · {run.progress}%
            </p>
            <progress className="zd-progress" max={100} value={run.progress} aria-label="Progresso da clonagem" />
          </div>
        )}
        {history.length ? (
          <ul className="divide-y divide-white/10">
            {history.slice(0, 3).map((entry) => (
              <li
                className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                key={entry.id}
              >
                <div className="min-w-0">
                  <p className="break-words font-semibold">{entry.origin} → {entry.destination}</p>
                  <p className="zd-muted">
                    {entry.status || 'Execução registrada'} · {entry.copiedItems}{' '}
                    {entry.copiedItems === 1 ? 'item criado' : 'itens criados'}
                  </p>
                </div>
                <time className="zd-muted" dateTime={entry.date}>{formatDate(entry.date)}</time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="zd-empty">Nenhuma clonagem registrada nesta conta.</p>
        )}
      </section>
    </>
  );
}

function CloneTools({
  guilds,
  history,
  onHistory,
  draft,
  setDraft,
  run,
  setRun,
}) {
  const [options, setOptions] = useState({
    channels: true,
    roles: true,
    categories: true,
    permissions: true,
    topics: true,
    slowmode: true,
    voice: true,
    roleAppearance: true,
    branding: false,
    customName: null,
  });
  const [confirmed, setConfirmed] = useState(false);
  const [accountMessage, setAccountMessage] = useState('');
  const pollRef = useRef(null);

  useEffect(() => () => {
    if (pollRef.current) clearTimeout(pollRef.current);
  }, []);

  const origin = guilds.find((guild) => guild.id === draft.origin) || null;
  const destination = guilds.find((guild) => guild.id === draft.destination) || null;
  const sourceBranding = guildIcon(origin, 512);
  const sourceBanner = guildBanner(origin, 1024);
  const previewName = options.customName?.trim() || origin?.name || '';

  const validation = !origin || !destination
    ? 'Selecione os servidores de origem e destino.'
    : draft.origin === draft.destination
      ? 'Escolha servidores diferentes para a origem e o destino.'
      : !options.channels && !options.roles && !options.categories
        ? 'Selecione canais, categorias ou cargos para copiar.'
        : options.branding && options.customName !== null && options.customName.trim().length < 2
          ? 'Informe um nome personalizado com pelo menos 2 caracteres.'
          : null;
  const ready = validation === null;
  const optionCount = [options.channels, options.roles, options.categories, options.permissions].filter(Boolean).length;

  const setOption = (key, value) => {
    setOptions((current) => ({ ...current, [key]: value }));
    setConfirmed(false);
  };

  const start = async () => {
    if (!ready || !confirmed || run.active) return;
    setRun({ active: true, progress: 0, status: 'Iniciando clonagem...', outcome: null, result: null, error: '' });
    try {
      const { jobId } = await api.startClone({
        originId: draft.origin,
        destinationId: draft.destination,
        options,
      });
      const poll = async () => {
        try {
          const job = await api.cloneStatus(jobId);
          const running = job.status === 'running';
          setRun((current) => ({
            ...current,
            active: running,
            progress: job.progress,
            status: job.phase,
            outcome: running ? null : job.status,
            result: job.result,
          }));
          if (running) {
            pollRef.current = setTimeout(poll, 700);
          } else {
            const latest = await api.history();
            onHistory(latest.entries);
          }
        } catch (error) {
          setRun((current) => ({
            ...current,
            active: false,
            error: error.message || 'Falha ao consultar a clonagem.',
          }));
        }
      };
      poll();
    } catch (error) {
      setRun((current) => ({
        ...current,
        active: false,
        error: error.message || 'Falha ao iniciar a clonagem.',
      }));
    }
  };

  return (
    <>
      <div className="zd-tool-stack">
        <fieldset
          className="zd-card zd-section-card zd-tool-servers relative z-20"
          disabled={run.active}
          aria-labelledby="zd-servers-title"
        >
          <div className="zd-tool-heading">
            <span className="zd-tool-heading-icon" aria-hidden="true">
              <Icon name="git-pull-request-arrow" size={19} />
            </span>
            <div>
              <h2 id="zd-servers-title">Servidores da clonagem</h2>
              <p className="zd-muted">Escolha um servidor de origem e um destino que você gerencia.</p>
            </div>
          </div>
          <div className="zd-tool-grid">
            <ServerPicker
              label="Servidor de origem"
              description="Servidor usado como modelo."
              icon={<FolderIcon />}
              guilds={guilds}
              value={draft.origin}
              onChange={(value) => {
                setDraft((current) => ({ ...current, origin: value }));
                setConfirmed(false);
                setOptions((current) => ({ ...current, branding: false, customName: null }));
              }}
              placeholder="Escolha o servidor de origem"
            />
            <ServerPicker
              label="Servidor de destino"
              description="Servidor que receberá a estrutura."
              icon={<DestinationIcon />}
              guilds={guilds}
              value={draft.destination}
              onChange={(value) => {
                setDraft((current) => ({ ...current, destination: value }));
                setConfirmed(false);
              }}
              filter={canManageGuild}
              placeholder="Escolha o servidor de destino"
            />
          </div>
          {origin && draft.origin === draft.destination && (
            <p className="zd-muted zd-warning mt-3" role="alert">Selecione servidores diferentes.</p>
          )}
        </fieldset>

        <fieldset className="zd-card zd-section-card" disabled={run.active} aria-labelledby="zd-options-title">
          <div className="zd-tool-heading">
            <span className="zd-tool-heading-icon" aria-hidden="true">
              <Icon name="list-checks" size={19} />
            </span>
            <div>
              <h2 id="zd-options-title">O que copiar</h2>
              <p className="zd-muted">Escolha as partes da estrutura que vão para o destino.</p>
            </div>
            <span className="zd-tool-count">{optionCount} de 4</span>
          </div>
          <div className="zd-tool-grid">
            <ToolOption
              checked={options.channels}
              onChange={(value) => setOption('channels', value)}
              label="Canais"
              description="Canais de texto e voz"
              icon={<HashLinesIcon />}
            />
            <ToolOption
              checked={options.roles}
              onChange={(value) => setOption('roles', value)}
              label="Cargos"
              description="Estrutura de cargos"
              icon={<TagIcon />}
            />
            <ToolOption
              checked={options.categories}
              onChange={(value) => setOption('categories', value)}
              label="Categorias"
              description="Grupos de canais"
              icon={<GridIcon />}
            />
            <ToolOption
              checked={options.permissions}
              onChange={(value) => setOption('permissions', value)}
              label="Permissões"
              description="Regras de acesso"
              icon={<ShieldIcon />}
            />
          </div>
          <details className="group mt-4 rounded-xl border border-white/10">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-3 py-3 text-sm font-semibold focus-visible:outline focus-visible:outline-violet-400 [&::-webkit-details-marker]:hidden">
              Configurações avançadas
              <Icon name="chevron-down" size={17} className="motion-safe:transition-transform group-open:rotate-180" />
            </summary>
            <div className="zd-tool-grid px-3 pb-3">
              <ToolOption
                disabled={!options.channels}
                checked={options.channels && options.topics}
                onChange={(value) => setOption('topics', value)}
                label="Tópicos dos canais"
                description="Descrições dos canais"
                icon={<Icon name="text-align-start" size={14} />}
              />
              <ToolOption
                disabled={!options.channels}
                checked={options.channels && options.slowmode}
                onChange={(value) => setOption('slowmode', value)}
                label="Modo lento"
                description="Intervalo entre mensagens"
                icon={<Icon name="clock" size={14} />}
              />
              <ToolOption
                disabled={!options.channels}
                checked={options.channels && options.voice}
                onChange={(value) => setOption('voice', value)}
                label="Configurações de voz"
                description="Taxa de áudio e limite de usuários"
                icon={<Icon name="mic" size={14} />}
              />
              <ToolOption
                disabled={!options.roles}
                checked={options.roles && options.roleAppearance}
                onChange={(value) => setOption('roleAppearance', value)}
                label="Aparência dos cargos"
                description="Cor e exibição separada dos membros"
                icon={<Icon name="palette" size={14} />}
              />
            </div>
          </details>
          {!options.channels && !options.roles && !options.categories && (
            <p className="zd-muted zd-warning mt-3">Selecione pelo menos canais, cargos ou categorias.</p>
          )}
        </fieldset>
      </div>

      <div className="zd-tool-stack">
        <section className="zd-card zd-section-card zd-tool-review">
          <div className="zd-tool-heading">
            <span className="zd-tool-heading-icon" aria-hidden="true">
              <Icon name="clipboard-check" size={19} />
            </span>
            <div>
              <h2>Revisar e iniciar</h2>
              <p className="zd-muted">Confira a configuração antes de executar.</p>
            </div>
          </div>
          <dl className="grid gap-2">
            {[
              { label: 'Origem', guild: origin },
              { label: 'Destino', guild: destination },
            ].map(({ label, guild }) => (
              <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/20 p-3" key={label}>
                <span className="zd-tool-option-icon shrink-0" aria-hidden="true">
                  {guildIcon(guild, 64) ? (
                    <img src={guildIcon(guild, 64)} width="32" height="32" className="rounded-md" alt="" />
                  ) : (
                    <FolderIcon />
                  )}
                </span>
                <div className="min-w-0">
                  <dt className="zd-muted">{label}</dt>
                  <dd className="break-words font-semibold">{guild?.name || 'A definir'}</dd>
                  {guild && origin?.id === destination?.id && <p className="zd-muted">ID {guild.id}</p>}
                </div>
              </div>
            ))}
          </dl>
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Opções selecionadas">
            {[
              [options.channels, 'Canais'],
              [options.categories, 'Categorias'],
              [options.roles, 'Cargos'],
              [options.permissions, 'Permissões'],
              [options.branding, 'Identidade visual'],
            ].map(([enabled, label]) => (
              enabled ? (
                <li
                  className="rounded-full border border-violet-400/25 bg-violet-400/10 px-2.5 py-1 text-xs"
                  key={label}
                >
                  {label}
                </li>
              ) : null
            ))}
          </ul>
          {options.branding && origin && (
            <p className="zd-muted mt-2">
              Nome previsto no destino: <strong>{options.customName?.trim() || origin.name}</strong>
            </p>
          )}
          <p className="zd-muted zd-warning zd-tool-warning">
            <AlertTriangleIcon size={16} /> A execução pode remover canais ou cargos existentes no destino.
          </p>
          {ready && !run.active && (
            <label className="zd-tool-option zd-tool-confirm">
              <span>Revisei as alterações em {destination?.name}.</span>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
            </label>
          )}
          <button
            type="button"
            className="zd-primary zd-tool-start"
            onClick={start}
            disabled={!ready || !confirmed || run.active}
          >
            <ZapIcon /> {run.active ? 'Clonagem em andamento' : 'Iniciar clonagem'}
          </button>
          {!run.active && (validation || !confirmed) && (
            <p className="zd-muted mt-2">
              {validation || 'Marque a confirmação acima para liberar o botão.'}
            </p>
          )}
          <div role="status" aria-atomic="true">
            {run.error && <p className="zd-muted mt-3">{run.error}</p>}
            {run.active && !run.result && (
              <div className="mt-3">
                <p className="zd-muted">{run.status || 'Em andamento'} · {run.progress}%</p>
                <progress className="zd-progress" max={100} value={run.progress} aria-label="Progresso da clonagem" />
              </div>
            )}
            {run.result && !run.active && (
              <div className="mt-4 flex items-start gap-3 rounded-xl border border-white/15 bg-white/5 p-4">
                {run.outcome === 'finished' && run.result.errors === 0 ? (
                  <Icon name="circle-check" size={20} className="shrink-0 text-emerald-400" />
                ) : (
                  <AlertTriangleIcon size={20} className="shrink-0 text-amber-400" />
                )}
                <div>
                  <p className="font-semibold">
                    {run.outcome === 'failed'
                      ? 'Clonagem interrompida'
                      : run.result.errors > 0
                        ? 'Clonagem concluída com erros'
                        : 'Clonagem concluída'}
                  </p>
                  <p className="zd-muted">
                    {run.result.items} {run.result.items === 1 ? 'item criado' : 'itens criados'} no destino
                    {run.result.errors > 0
                      ? ` · ${run.result.errors} ${run.result.errors === 1 ? 'erro' : 'erros'}`
                      : ''}.
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="zd-card zd-section-card" aria-labelledby="zd-branding-title">
          <div className="zd-tool-heading">
            <span className="zd-tool-heading-icon" aria-hidden="true"><Icon name="image" size={19} /></span>
            <div>
              <h2 id="zd-branding-title">Identidade visual do servidor</h2>
              <p className="zd-muted">Personalize o nome e o ícone do destino.</p>
            </div>
          </div>
          {origin ? (
            <details className="group rounded-xl border border-white/10">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-3 py-3 text-sm font-semibold focus-visible:outline focus-visible:outline-violet-400 [&::-webkit-details-marker]:hidden">
                Copiar identidade visual
                <Icon name="chevron-down" size={17} className="motion-safe:transition-transform group-open:rotate-180" />
              </summary>
              <div className="px-3 pb-3">
                <label className="zd-tool-option zd-tool-confirm mb-3">
                  <span>Aplicar identidade visual ao destino</span>
                  <input
                    type="checkbox"
                    checked={options.branding}
                    disabled={run.active}
                    onChange={(event) => setOption('branding', event.target.checked)}
                  />
                </label>
                <div className="mb-3 flex items-center gap-3 rounded-xl border border-violet-400/20 bg-violet-400/5 p-3">
                  {sourceBranding ? (
                    <img src={sourceBranding} alt="" width="44" height="44" className="rounded-lg" />
                  ) : (
                    <Icon name="image" size={24} />
                  )}
                  <div className="min-w-0">
                    <p className="zd-muted">Prévia do destino</p>
                    <strong className="break-words">{previewName || 'Informe um nome'}</strong>
                    {!sourceBranding && <p className="zd-muted">O destino mantém o ícone atual.</p>}
                  </div>
                </div>
                <div className="grid gap-3 rounded-xl border border-white/10 bg-black/15 p-3">
                  <fieldset disabled={run.active} className="min-w-0">
                    <legend className="mb-2 text-sm font-semibold">Nome do servidor</legend>
                    <div className="grid gap-2 min-[420px]:grid-cols-2">
                      {[
                        { label: 'Nome original', custom: false, icon: 'copy' },
                        { label: 'Personalizado', custom: true, icon: 'text-align-start' },
                      ].map((item) => (
                        <label
                          className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 p-3 text-sm font-medium hover:bg-violet-400/5 focus-within:outline focus-within:outline-violet-400 has-[:checked]:border-violet-400/60 has-[:checked]:bg-violet-400/10 has-[:disabled]:cursor-not-allowed"
                          key={item.label}
                        >
                          <input
                            type="radio"
                            name="server-branding-name"
                            className="sr-only"
                            checked={(options.customName !== null) === item.custom}
                            onChange={() => {
                              setOptions((current) => ({
                                ...current,
                                customName: item.custom ? '' : null,
                              }));
                              setConfirmed(false);
                              setAccountMessage('');
                            }}
                          />
                          <Icon name={item.icon} size={16} className="shrink-0 text-violet-300" />
                          <span>{item.label}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {options.customName !== null && (
                    <label className="grid gap-2 text-sm">
                      Nome personalizado
                      <input
                        disabled={run.active}
                        value={options.customName}
                        aria-invalid={options.branding && previewName.length < 2}
                        onChange={(event) => {
                          setOptions((current) => ({ ...current, customName: event.target.value }));
                          setAccountMessage('');
                          setConfirmed(false);
                        }}
                        maxLength={100}
                        className="rounded-lg border border-white/10 bg-black/30 px-3 py-2"
                      />
                      {options.branding && previewName.length < 2 && (
                        <small className="zd-warning">Digite pelo menos 2 caracteres.</small>
                      )}
                    </label>
                  )}
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      className="zd-secondary"
                      disabled={!previewName}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(previewName);
                          setAccountMessage('Nome copiado.');
                        } catch {
                          setAccountMessage('Selecione o nome na prévia para copiá-lo.');
                        }
                      }}
                    >
                      <Icon name="copy" size={16} /> Copiar nome
                    </button>
                    {accountMessage && <span className="zd-muted" role="status">{accountMessage}</span>}
                  </div>
                </div>
                <div className="mt-3 grid gap-2 min-[420px]:grid-cols-2">
                  {[
                    { label: 'Ícone', url: sourceBranding },
                    { label: 'Banner', url: sourceBanner },
                  ].map((image) => (
                    <div className="rounded-xl border border-white/10 p-3 text-sm" key={image.label}>
                      <strong className="mb-2 flex items-center gap-2">
                        <Icon name="image" size={16} className="text-violet-300" />
                        {image.label}
                      </strong>
                      {image.url ? (
                        <a
                          className="zd-secondary"
                          href={image.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Abrir ${image.label.toLowerCase()}`}
                        >
                          Abrir imagem <Icon name="chevron-right" size={15} />
                        </a>
                      ) : (
                        <span className="zd-muted">Indisponível</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </details>
          ) : (
            <p className="zd-muted">Selecione um servidor de origem para consultar a identidade visual.</p>
          )}
        </section>
      </div>
    </>
  );
}

function WebsiteTool() {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setStatus('');
    let parsed;
    try {
      parsed = new URL(url.trim());
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error();
    } catch {
      setStatus('Informe um endereço HTTPS válido, sem usuário ou senha.');
      return;
    }
    setBusy(true);
    try {
      const result = await api.exportWebsite(parsed.href);
      downloadBlob(result.blob, `${parsed.hostname}.zip`);
      setStatus(`ZIP pronto: HTML e ${result.downloaded} de ${result.found} arquivos externos encontrados.`);
    } catch (error) {
      setStatus(error.message || 'Falha ao montar o ZIP.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="zd-card zd-section-card max-w-3xl">
      <div className="zd-tool-heading">
        <span className="zd-tool-heading-icon" aria-hidden="true"><Icon name="globe" size={19} /></span>
        <div>
          <h2>Exportar página em ZIP</h2>
          <p className="zd-muted">Use uma página sua ou que você tenha autorização para copiar.</p>
        </div>
      </div>
      <form className="grid gap-3" onSubmit={submit}>
        <label className="grid gap-2 text-sm font-semibold">
          Endereço da página
          <input
            type="url"
            value={url}
            onChange={(event) => {
              setUrl(event.target.value);
              setStatus('');
            }}
            placeholder="https://exemplo.com/pagina"
            className="min-w-0 rounded-lg border border-white/15 bg-black/20 px-3 py-2"
            disabled={busy}
            required
          />
        </label>
        <p className="zd-muted">
          O ZIP reúne o HTML e os recursos públicos acessíveis. O manifesto indica os arquivos que ficaram de fora.
        </p>
        <button type="submit" className="zd-primary justify-self-start" disabled={busy}>
          {busy ? 'Montando ZIP…' : 'Baixar ZIP'}
        </button>
        <p className="zd-muted" role="status">{status}</p>
      </form>
    </section>
  );
}

function EmojiTool({ guilds }) {
  const [guildId, setGuildId] = useState('');
  const [emojis, setEmojis] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const search = async () => {
    if (busy || !guildId) return;
    setBusy(true);
    setEmojis(null);
    setStatus('Buscando emojis…');
    try {
      const result = await api.emojis(guildId);
      setEmojis(result.emojis);
      setStatus(result.emojis.length
        ? `${result.emojis.length} emojis encontrados.`
        : 'Este servidor não tem emojis personalizados disponíveis.');
    } catch (error) {
      setStatus(error.status === 403
        ? 'A conta não tem acesso aos emojis deste servidor.'
        : 'Falha ao carregar os emojis.');
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    if (busy || !emojis?.length) return;
    setBusy(true);
    setStatus('Preparando zunder.zip…');
    try {
      const result = await api.exportEmojis(guildId);
      downloadBlob(result.blob, 'zunder.zip');
      setStatus(`Download iniciado com ${emojis.length} emojis.`);
    } catch {
      setStatus('Não foi possível montar o ZIP. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="zd-card zd-section-card max-w-3xl">
      <div className="zd-tool-heading">
        <span className="zd-tool-heading-icon" aria-hidden="true"><Icon name="image" size={19} /></span>
        <div>
          <h2>Exportar emojis</h2>
          <p className="zd-muted">Emojis estáticos em PNG e animados em GIF.</p>
        </div>
      </div>
      <fieldset disabled={busy} className="relative z-10 min-w-0">
        <ServerPicker
          label="Servidor de origem"
          description="Escolha o servidor que contém os emojis."
          icon={<FolderIcon />}
          guilds={guilds}
          value={guildId}
          onChange={(value) => {
            setGuildId(value);
            setEmojis(null);
            setStatus('');
          }}
          placeholder="Escolha um servidor"
        />
      </fieldset>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="zd-secondary" disabled={busy || !guildId} onClick={search}>
          Buscar emojis
        </button>
        <button type="button" className="zd-primary" disabled={busy || !emojis?.length} onClick={download}>
          Baixar zunder.zip
        </button>
      </div>
      <p className="zd-muted mt-3" role="status">{status}</p>
      {Boolean(emojis?.length) && (
        <ul aria-label="Prévia dos emojis" className="mt-4 grid max-h-80 grid-cols-2 gap-2 overflow-auto sm:grid-cols-4">
          {emojis.map((emoji) => (
            <li className="grid justify-items-center gap-2 rounded-xl border border-white/10 p-3" key={emoji.id}>
              <img src={emoji.url} alt="" width="40" height="40" loading="lazy" />
              <span title={emoji.name} className="w-full truncate text-center text-xs">{emoji.name}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ProjectTool({ guilds }) {
  const [guildId, setGuildId] = useState('');
  const [guild, setGuild] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const load = async () => {
    if (busy || !guildId) return;
    setBusy(true);
    setStatus('Consultando o servidor…');
    try {
      const result = await api.branding(guildId);
      setGuild(result.guild);
      setStatus('');
    } catch {
      setGuild(guilds.find((item) => item.id === guildId) || null);
      setStatus('O Discord não retornou todos os detalhes. A prévia mostra os dados já disponíveis.');
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    if (busy || !guild) return;
    setBusy(true);
    setStatus('Preparando zunder.zip…');
    try {
      const result = await api.exportBranding(guildId);
      downloadBlob(result.blob, 'zunder.zip');
      setStatus('Download iniciado.');
    } catch {
      setStatus('Não foi possível baixar as imagens. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  const images = [
    { label: 'Logo', url: guild?.iconUrl || null },
    { label: 'Banner', url: guild?.bannerUrl || null },
  ];

  return (
    <section className="zd-card zd-section-card max-w-3xl">
      <div className="zd-tool-heading">
        <span className="zd-tool-heading-icon" aria-hidden="true"><Icon name="image" size={19} /></span>
        <div>
          <h2>Identidade visual do projeto</h2>
          <p className="zd-muted">Confira a logo e o banner antes de baixar.</p>
        </div>
      </div>
      <fieldset disabled={busy} className="relative z-10 min-w-0">
        <ServerPicker
          label="Servidor de origem"
          description="Selecione o servidor que contém as imagens."
          icon={<FolderIcon />}
          guilds={guilds}
          value={guildId}
          onChange={(value) => {
            setGuildId(value);
            setGuild(null);
            setStatus('');
          }}
          placeholder="Escolha um servidor"
        />
      </fieldset>
      {guild && (
        <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          {images.map((image) => (
            <figure className="grid gap-2 rounded-xl border border-white/10 bg-black/20 p-3" key={image.label}>
              <figcaption className="text-sm font-semibold">{image.label}</figcaption>
              <div className="grid h-32 place-items-center overflow-hidden rounded-lg bg-violet-400/5">
                {image.url ? (
                  <img
                    src={image.url}
                    alt={`${image.label} de ${guild.name}`}
                    className="h-full max-h-32 w-full object-contain"
                  />
                ) : (
                  <span className="zd-muted">Indisponível</span>
                )}
              </div>
            </figure>
          ))}
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="zd-secondary" disabled={busy || !guildId} onClick={load}>
          <Icon name="image" size={16} /> Carregar prévia
        </button>
        <button type="button" className="zd-primary" disabled={busy || !images.some((image) => image.url)} onClick={download}>
          Baixar zunder.zip
        </button>
      </div>
      <p className="zd-muted mt-3" role="status">{status}</p>
    </section>
  );
}

function ActivityView({ history, run }) {
  return (
    <section className="zd-card zd-section-card">
      <h2>Histórico de clonagens</h2>
      {run.active && (
        <p className="zd-muted mt-3" role="status">{run.status || 'Clonagem em andamento'} · {run.progress}%</p>
      )}
      {history.length === 0 && (
        <p className="zd-muted mt-3">As novas clonagens e seus registros aparecem aqui.</p>
      )}
      <ul className="mt-4 grid gap-3">
        {history.map((entry) => (
          <li className="grid gap-3 rounded-xl border border-white/10 p-4" key={entry.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{entry.status || 'Execução registrada'}</strong>
              <time className="zd-muted" dateTime={entry.date}>{formatLongDate(entry.date)}</time>
            </div>
            <dl className="grid gap-2 sm:grid-cols-2">
              {[
                { label: 'Origem', name: entry.origin, icon: entry.originIcon },
                { label: 'Destino', name: entry.destination, icon: entry.destinationIcon },
              ].map((item) => (
                <div className="flex min-w-0 items-center gap-3 rounded-lg border border-white/10 p-3" key={item.label}>
                  <span className="zd-tool-heading-icon shrink-0" aria-hidden="true">
                    {item.icon ? (
                      <img
                        src={item.icon}
                        alt=""
                        loading="lazy"
                        width="36"
                        height="36"
                        className="rounded-lg"
                        onError={(event) => {
                          event.currentTarget.hidden = true;
                        }}
                      />
                    ) : (
                      <FolderIcon />
                    )}
                  </span>
                  <div className="min-w-0">
                    <dt className="zd-muted">{item.label}</dt>
                    <dd className="break-words font-semibold">{item.name}</dd>
                  </div>
                </div>
              ))}
            </dl>
            <p className="zd-muted">
              {entry.copiedItems} {entry.copiedItems === 1 ? 'item criado' : 'itens criados'}
              {entry.errors ? ` · ${entry.errors} ${entry.errors === 1 ? 'erro' : 'erros'}` : ''}
            </p>
            {entry.logs?.length > 0 && (
              <details className="rounded-lg border border-white/10 px-3 py-2">
                <summary className="cursor-pointer text-sm font-semibold">
                  Ver registros da execução ({entry.logs.length})
                </summary>
                <ActivityLogs logs={entry.logs} />
              </details>
            )}
            {entry.copiedItems > 0 && <TemplateActions entry={entry} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AccountView({ profile, run, onLogout }) {
  const [message, setMessage] = useState('');

  const copy = async (value, label) => {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(`${label} copiado.`);
    } catch {
      setMessage('Selecione o texto no perfil para copiá-lo.');
    }
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section className="zd-card zd-section-card zd-account !max-w-none">
        <div className="zd-account-profile">
          <Avatar profile={profile} className="zd-avatar" />
          <div>
            <h2>{profile.name}</h2>
            <p>@{profile.username}</p>
          </div>
          <StatusPill>Discord conectado</StatusPill>
        </div>
        <dl>
          <div>
            <dt>ID do Discord</dt>
            <dd className="font-mono">{profile.id}</dd>
          </div>
          <div>
            <dt>Nome de usuário</dt>
            <dd>@{profile.username}</dd>
          </div>
        </dl>
        <div className="zd-account-actions">
          <button type="button" className="zd-secondary" onClick={() => copy(profile.id, 'ID')}>
            <Icon name="copy" size={16} /> Copiar ID
          </button>
          <button type="button" className="zd-secondary" onClick={() => copy(profile.username, 'Nome de usuário')}>
            <Icon name="copy" size={16} /> Copiar usuário
          </button>
          <a
            className="zd-secondary"
            href={`https://discord.com/users/${encodeURIComponent(profile.id)}`}
            target="_blank"
            rel="noreferrer"
          >
            Abrir no Discord <Icon name="arrow-right" size={16} />
          </a>
        </div>
        <p role="status">{message}</p>
      </section>
      <section className="zd-card zd-section-card">
        <h2>Sessão</h2>
        <p className="zd-muted my-3">
          {run.active
            ? 'Aguarde a execução terminar para desconectar.'
            : 'Encerre a conexão atual com o painel.'}
        </p>
        <button
          type="button"
          className="zd-secondary zd-signout"
          onClick={onLogout}
          disabled={run.active}
        >
          <Icon name="log-out" size={16} /> Desconectar
        </button>
      </section>
    </div>
  );
}

function AppearanceView({ theme, setTheme, reducedMotion, setReducedMotion }) {
  return (
    <>
      <section className="zd-card zd-section-card zd-themepicker" aria-labelledby="themes-title">
        <h2 id="themes-title">Temas do painel</h2>
        <div className="zd-theme-grid" role="radiogroup" aria-labelledby="themes-title">
          {THEMES.map((option) => (
            <label className="zd-theme-option" data-preview={option.value} key={option.value}>
              <input
                type="radio"
                name="dashboard-theme"
                checked={theme === option.value}
                onChange={() => setTheme(option.value)}
              />
              <span className="zd-theme-swatch" aria-hidden="true">
                <span className="zd-preview-sidebar"><i /><i /><i /></span>
                <span className="zd-preview-main">
                  <i />
                  <b />
                  <span><i /><i /><i /></span>
                </span>
              </span>
              <span className="zd-theme-name">
                <strong>{option.label}</strong>
                {theme === option.value && (
                  <span aria-hidden="true"><Icon name="circle-check" size={13} /> Ativo</span>
                )}
              </span>
              <small>{option.description}</small>
            </label>
          ))}
        </div>
      </section>
      <label className="zd-card zd-section-card zd-motion">
        <Icon name="sliders-horizontal" size={19} />
        <span>
          <strong>Reduzir animações</strong>
          <small>Limita o movimento na interface.</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Reduzir animações"
          checked={reducedMotion}
          onChange={(event) => setReducedMotion(event.target.checked)}
        />
      </label>
    </>
  );
}

function GuideView({ onNavigate }) {
  const steps = [
    {
      icon: 'git-pull-request-arrow',
      title: 'Escolha os servidores',
      description: 'Selecione a origem que você tem autorização para copiar e o destino que você gerencia.',
    },
    {
      icon: 'clipboard-check',
      title: 'Revise o que vai para o destino',
      description: 'Selecione canais, categorias, cargos e permissões. Confira o nome do destino antes de iniciar.',
    },
    {
      icon: 'activity',
      title: 'Confira o resultado',
      description: 'Ao terminar, veja o total de itens criados e os erros na aba Clonar Servidor. Consulte a origem e o destino da cópia em Atividade.',
    },
  ];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section className="zd-card zd-section-card" aria-labelledby="guide-steps">
        <h2 id="guide-steps">Como usar o clonador</h2>
        <ol className="my-4 divide-y divide-white/10">
          {steps.map((step) => (
            <li className="flex items-start gap-3 py-4" key={step.title}>
              <span className="zd-tool-heading-icon" aria-hidden="true"><Icon name={step.icon} size={19} /></span>
              <div>
                <h3 className="mb-1 font-semibold">{step.title}</h3>
                <p className="zd-muted">{step.description}</p>
              </div>
            </li>
          ))}
        </ol>
        <button type="button" className="zd-primary" onClick={() => onNavigate('tools')}>
          Abrir Clonar Servidor <Icon name="arrow-right" size={16} />
        </button>
      </section>
      <aside className="grid gap-4" aria-label="Antes de iniciar">
        <div className="zd-card zd-section-card">
          <div className="flex items-center gap-2 zd-warning">
            <AlertTriangleIcon size={19} />
            <h2>Alterações no destino</h2>
          </div>
          <p className="zd-muted mt-2">
            A clonagem pode remover canais ou cargos existentes. Confira se você selecionou o servidor certo antes de confirmar.
          </p>
        </div>
        <div className="zd-card zd-section-card">
          <div className="flex items-center gap-2">
            <Icon name="shield-check" size={19} />
            <h2>Escopo e acesso</h2>
          </div>
          <p className="zd-muted mt-2">
            Mensagens e membros ficam fora da cópia. Mantenha suas credenciais privadas.
          </p>
        </div>
      </aside>
    </div>
  );
}

function viewDescription(view) {
  return {
    tools: 'Configure uma cópia da estrutura do Discord.',
    website: 'Baixe o HTML e os arquivos públicos de uma página em ZIP.',
    emoji: 'Escolha um servidor e baixe seus emojis personalizados.',
    project: 'Exporte a logo e o banner de um servidor.',
    activity: 'Consulte o histórico de clonagens desta conta neste navegador.',
    account: 'Gerencie a sessão atual do Discord.',
    appearance: 'Personalize o painel. As escolhas são salvas neste navegador.',
    guide: 'Da escolha dos servidores à conferência do resultado.',
  }[view] || null;
}

export function Panel({
  profile,
  guilds,
  history: initialHistory,
  metrics,
  onLogout,
}) {
  const [view, setView] = useState('overview');
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('zender_dashboard_theme');
      return THEMES.some((item) => item.value === saved) ? saved : 'violeta';
    } catch {
      return 'violeta';
    }
  });
  const [reducedMotion, setReducedMotion] = useState(() => {
    try {
      return Boolean(JSON.parse(localStorage.getItem('pinguim_settings') || '{}').reducedMotion);
    } catch {
      return false;
    }
  });
  const [history, setHistory] = useState(initialHistory || []);
  const [draft, setDraft] = useState({ origin: '', destination: '' });
  const [run, setRun] = useState({
    active: false,
    progress: 0,
    status: '',
    outcome: null,
    result: null,
    error: '',
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef(null);
  const headingRef = useRef(null);
  const firstRender = useRef(true);

  useEffect(() => {
    setHistory(initialHistory || []);
  }, [initialHistory]);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = String(reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    try {
      localStorage.setItem('zender_dashboard_theme', theme);
    } catch {}
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('pinguim_settings', JSON.stringify({ reducedMotion }));
    } catch {}
    document.documentElement.dataset.reducedMotion = String(reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [view]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 700px)');
    const close = () => {
      if (media.matches) return;
      if (drawerRef.current?.open) drawerRef.current.close();
      setDrawerOpen(false);
    };
    media.addEventListener('change', close);
    return () => media.removeEventListener('change', close);
  }, []);

  const selectView = (next) => {
    if (next === view) return;
    setView(next);
  };

  const openDrawer = () => {
    if (drawerRef.current && !drawerRef.current.open) {
      drawerRef.current.showModal();
      setDrawerOpen(true);
    }
  };
  const closeDrawer = () => {
    drawerRef.current?.close();
    setDrawerOpen(false);
  };

  const currentLabel = NAV_GROUPS.flatMap((group) => group.items).find((item) => item.id === view)?.label;
  const managed = guilds.filter(canManageGuild).length;
  const draftNames = {
    origin: guilds.find((guild) => guild.id === draft.origin)?.name || '',
    destination: guilds.find((guild) => guild.id === draft.destination)?.name || '',
  };

  const brand = (close) => (
    <button
      type="button"
      className="zender-wordmark zd-brand"
      aria-label="Visão geral da Zunder Apps"
      onClick={() => {
        close?.();
        selectView('overview');
      }}
    >
      <Wordmark />
      <span className="zd-nav-label">ZUNDER <strong>APPS</strong></span>
    </button>
  );

  return (
    <div className="zender-panel zd" data-theme={theme}>
      <a className="zd-skip" href="#painel">Ir para o conteúdo</a>
      <Sidebar
        brand={brand}
        drawerRef={drawerRef}
        closeDrawer={closeDrawer}
        onDrawerClose={() => setDrawerOpen(false)}
      >
        <SidebarNav view={view} onSelect={selectView} />
      </Sidebar>
      <div className="zd-main">
        <header className="zd-topbar">
          <div className="zd-topbar-start">
            <button
              type="button"
              className="zd-menu-trigger"
              aria-label="Abrir menu do painel"
              aria-haspopup="dialog"
              aria-expanded={drawerOpen}
              onClick={openDrawer}
            >
              <Icon name="menu" size={19} />
            </button>
            <div className="zd-breadcrumb">
              <span>Painel</span>
              <Icon name="chevron-right" size={14} />
              <strong>{currentLabel}</strong>
            </div>
          </div>
          <button
            type="button"
            className="zd-profile-button"
            onClick={() => selectView('account')}
            aria-label={`Minha conta, ${profile.name}`}
          >
            <Avatar profile={profile} className="zd-avatar" />
            <span>{profile.name}</span>
          </button>
        </header>

        <main id="painel" className="zd-content">
          {view === 'overview' ? (
            <Overview
              profile={profile}
              guilds={guilds}
              history={history}
              metrics={{ connected: guilds.length, managed }}
              draft={draftNames}
              run={run}
              onNavigate={selectView}
            />
          ) : (
            <>
              <div className="zd-page-heading">
                <h1 ref={headingRef} tabIndex={-1}>{currentLabel}</h1>
                {viewDescription(view) && <p>{viewDescription(view)}</p>}
              </div>
              {view === 'website' && <WebsiteTool />}
              {view === 'emoji' && <EmojiTool guilds={guilds} />}
              {view === 'project' && <ProjectTool guilds={guilds} />}
              {view === 'activity' && <ActivityView history={history} run={run} />}
              {view === 'account' && <AccountView profile={profile} run={run} onLogout={onLogout} />}
              {view === 'appearance' && (
                <AppearanceView
                  theme={theme}
                  setTheme={setTheme}
                  reducedMotion={reducedMotion}
                  setReducedMotion={setReducedMotion}
                />
              )}
              {view === 'guide' && <GuideView onNavigate={selectView} />}
            </>
          )}
          <div
            className={view === 'tools' ? 'zd-tools' : ''}
            style={view === 'tools' ? undefined : { display: 'none' }}
          >
            <CloneTools
              guilds={guilds}
              history={history}
              onHistory={setHistory}
              draft={draft}
              setDraft={setDraft}
              run={run}
              setRun={setRun}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
