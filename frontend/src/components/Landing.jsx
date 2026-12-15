import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { HeroTitle } from './BlurText.jsx';
import { Icon } from './icons.jsx';

const COMMUNITY_URL = 'https://github.com/iammatheuszn';
const DockContext = createContext({ mouseX: Infinity });

function Dock({ children, className, label }) {
  const [mouseX, setMouseX] = useState(Infinity);
  return (
    <nav
      className={`flex items-center ${className || ''}`}
      aria-label={label}
      onPointerMove={(event) => {
        if (event.pointerType === 'mouse') setMouseX(event.clientX);
      }}
      onPointerLeave={() => setMouseX(Infinity)}
      onPointerCancel={() => setMouseX(Infinity)}
    >
      <DockContext.Provider value={{ mouseX }}>{children}</DockContext.Provider>
    </nav>
  );
}

function DockItem({ children, className, href, ...props }) {
  const classes = `inline-flex items-center justify-center ${className || ''}`;
  if (typeof href === 'string') {
    return <a href={href} className={classes} {...props}>{children}</a>;
  }
  return <button type="button" className={classes} {...props}>{children}</button>;
}

function DockIcon({ children, className }) {
  const { mouseX } = useContext(DockContext);
  const ref = useRef(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    if (!Number.isFinite(mouseX) || !ref.current) {
      setScale(1);
      return;
    }
    const rect = ref.current.getBoundingClientRect();
    const distance = Math.abs(mouseX - (rect.left + rect.width / 2));
    const proximity = 1 - distance / 84;
    setScale(1 + 0.52 * Math.max(0, proximity));
  }, [mouseX]);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center ${className || ''}`}
      style={{ transform: `scale(${scale})`, transition: 'transform 120ms ease-out' }}
    >
      {children}
    </span>
  );
}

export function Wordmark({ hero = false }) {
  return (
    <span className={hero ? 'zender-mark zender-mark-hero' : 'zender-mark'} aria-hidden="true">
      <img src="/zender-brand.webp" alt="" width="1000" height="917" />
    </span>
  );
}

const FEATURES = [
  {
    icon: 'layers',
    title: 'Canais e categorias',
    description: 'Leve a organização dos canais de texto e voz para o servidor de destino.',
  },
  {
    icon: 'shield-check',
    title: 'Cargos e permissões',
    description: 'Escolha quais cargos e regras de acesso o destino deve receber.',
  },
  {
    icon: 'activity',
    title: 'Progresso e registros',
    description: 'Veja o que foi concluído e confira os avisos ou erros de cada etapa.',
  },
];

const STEPS = [
  {
    icon: 'server',
    title: 'Escolha os servidores',
    description: 'Defina qual será usado como modelo e qual receberá a cópia.',
  },
  {
    icon: 'sliders-horizontal',
    title: 'Revise as opções',
    description: 'Veja o que será copiado e confirme o destino antes de iniciar.',
  },
  {
    icon: 'activity',
    title: 'Confira o resultado',
    description: 'Abra a aba Atividade para acompanhar a execução.',
  },
];

const OPTIONS = [
  { title: 'Canais', icon: 'hash' },
  { title: 'Categorias', icon: 'layers' },
  { title: 'Cargos', icon: 'tags' },
  { title: 'Permissões', icon: 'shield-check' },
];

const FAQ = [
  {
    icon: 'layers',
    title: 'O que é copiado?',
    answer: 'Você pode copiar canais, categorias, cargos e as regras de acesso selecionadas. Mensagens, membros e perfis ficam fora da cópia.',
  },
  {
    icon: 'shield-check',
    title: 'Quais permissões preciso ter?',
    answer: 'Você precisa ter acesso à origem e permissão de gerenciamento no destino. Algumas operações também exigem permissões para editar canais ou cargos.',
  },
  {
    icon: 'target',
    title: 'O que acontece com a estrutura no destino?',
    answer: 'A execução pode remover canais ou cargos existentes no destino. Confira o servidor e as opções marcadas na etapa de revisão.',
  },
];

function PreviewCard() {
  const [selected, setSelected] = useState(() => OPTIONS.map((option) => option.title));

  return (
    <div className="zender-hero-product">
      <figure className="zender-preview">
        <figcaption className="zender-preview-heading">
          <Wordmark hero />
          <strong>Configuração de exemplo</strong>
          <span>Demonstração</span>
        </figcaption>
        <div className="zender-preview-flow">
          <div className="zender-preview-node">
            <span className="zender-preview-icon"><Icon name="server" size={19} /></span>
            <span>
              <small>Origem</small>
              <strong>Comunidade Horizonte</strong>
            </span>
          </div>
          <Icon name="arrow-right" className="zender-preview-arrow" size={17} />
          <div className="zender-preview-node">
            <span className="zender-preview-icon"><Icon name="target" size={19} /></span>
            <span>
              <small>Destino</small>
              <strong>Cópia de teste</strong>
            </span>
          </div>
        </div>
        <fieldset className="zender-preview-options">
          <legend>O que copiar</legend>
          <div>
            {OPTIONS.map((option) => (
              <label key={option.title}>
                <Icon name={option.icon} size={15} />
                {option.title}
                <input
                  type="checkbox"
                  checked={selected.includes(option.title)}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setSelected((current) => (
                      checked
                        ? [...current, option.title]
                        : current.filter((item) => item !== option.title)
                    ));
                  }}
                />
              </label>
            ))}
          </div>
        </fieldset>
        <p className="zender-preview-summary" aria-live="polite">
          {selected.length} de {OPTIONS.length} opções selecionadas
        </p>
      </figure>
    </div>
  );
}

function Faq() {
  const [open, setOpen] = useState(null);
  return (
    <section id="duvidas" className="zender-section zender-faq" aria-labelledby="zender-faq-title">
      <div className="zender-section-heading">
        <h2 id="zender-faq-title">Dúvidas frequentes</h2>
        <a className="zender-faq-help" href={COMMUNITY_URL} target="_blank" rel="noopener noreferrer">
          <Icon name="message-circle" size={16} />
          {' '}Conversar na comunidade{' '}
          <Icon name="arrow-up-right" size={14} />
        </a>
      </div>
      <div className="zender-questions">
        {FAQ.map((item, index) => {
          const isOpen = open === index;
          return (
            <div className="zender-question" data-open={isOpen} key={item.title}>
              <h3>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-answer-${index}`}
                  onClick={() => setOpen((current) => (current === index ? null : index))}
                >
                  <span className="zender-question-label">
                    <Icon name={item.icon} size={17} />
                    {item.title}
                  </span>
                  <Icon name="chevron-down" className="zender-faq-chevron" size={17} />
                </button>
              </h3>
              <div id={`faq-answer-${index}`} className="zender-answer" aria-hidden={!isOpen}>
                <div>
                  <p>{item.answer}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function Landing({ onOpenPanel }) {
  return (
    <div className="zender-landing">
      <header className="zender-shell zender-nav">
        <a href="#" className="zender-wordmark" aria-label="Zunder Apps, início">
          <Wordmark />
          <span>ZUNDER <strong>APPS</strong></span>
        </a>
        <Dock label="Navegação principal" className="zender-dock">
          <DockItem className="zender-dock-item" href="#recursos" title="Recursos">
            <DockIcon className="zender-dock-icon"><Icon name="layers" size={16} /></DockIcon>
            <span className="zender-dock-label">Recursos</span>
          </DockItem>
          <DockItem
            className="zender-dock-item"
            href={COMMUNITY_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Comunidade"
          >
            <DockIcon className="zender-dock-icon"><Icon name="message-circle" size={16} /></DockIcon>
            <span className="zender-dock-label">Comunidade</span>
            <Icon name="arrow-up-right" className="zender-dock-external" size={12} />
          </DockItem>
          <DockItem
            className="zender-dock-item zender-dock-primary"
            onClick={onOpenPanel}
            title="Abrir painel"
          >
            <DockIcon className="zender-dock-icon"><Icon name="layout-dashboard" size={16} /></DockIcon>
            <span className="zender-dock-label">Abrir painel</span>
          </DockItem>
        </Dock>
      </header>

      <main className="zender-shell">
        <section className="zender-hero" aria-labelledby="zender-hero-title">
          <div className="zender-hero-copy">
            <p className="zender-eyebrow">Clonador para Discord</p>
            <HeroTitle />
            <p className="zender-hero-description">
              Escolha quais canais, categorias, cargos e permissões quer copiar para outro servidor que você gerencia.
            </p>
            <div className="zender-actions">
              <button type="button" onClick={onOpenPanel} className="zender-button">
                Abrir painel <Icon name="arrow-right" size={18} />
              </button>
              <a className="zender-resources-link" href="#como-funciona">
                Como funciona <Icon name="arrow-down" size={15} />
              </a>
            </div>
          </div>
          <PreviewCard />
        </section>

        <section id="recursos" className="zender-section zender-editorial" aria-labelledby="zender-features-title">
          <div className="zender-section-heading">
            <h2 id="zender-features-title">Recursos da clonagem</h2>
            <p className="zender-resources-intro">
              A estrutura pode ser copiada por partes. O painel registra o resultado de cada etapa.
            </p>
            <button type="button" className="zender-resources-action" onClick={onOpenPanel}>
              Abrir painel <Icon name="arrow-right" size={16} />
            </button>
          </div>
          <ul className="zender-feature-list">
            {FEATURES.map((feature) => (
              <li key={feature.title}>
                <span className="zender-feature-icon"><Icon name={feature.icon} size={21} /></span>
                <div>
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section id="como-funciona" className="zender-section" aria-labelledby="zender-steps-title">
          <div className="zender-section-heading">
            <h2 id="zender-steps-title">Como funciona</h2>
          </div>
          <ol className="zender-steps">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="zender-step-marker" aria-hidden="true">
                  <Icon name={step.icon} size={19} />
                  {index + 1}
                </span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </li>
            ))}
          </ol>
        </section>

        <Faq />
      </main>

      <footer className="zender-shell zender-footer">
        <span>© {new Date().getFullYear()} Zunder Apps</span>
        <nav aria-label="Rodapé">
          <a href="#recursos">Recursos</a>
          <a href="#como-funciona">Como funciona</a>
          <a href="#duvidas">Dúvidas</a>
          <a href={COMMUNITY_URL} target="_blank" rel="noopener noreferrer">
            Discord <Icon name="arrow-up-right" size={14} />
          </a>
        </nav>
      </footer>
    </div>
  );
}
