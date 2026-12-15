import crypto from 'node:crypto';
import {
  discordFetch,
  fetchGuild,
  fetchGuildChannels,
  guildIconUrl,
} from './discord.js';
import { addHistory } from './storage.js';
import { blobStore } from './store.js';

const jobs = new Map();
const activeByAccount = new Map();
const JOB_TTL = 1000 * 60 * 60;
const JOB_TTL_SECONDS = JOB_TTL / 1000;
const ACTIVE_TTL_SECONDS = 300;
const WAIT_MS = 500;

const DEMO = process.env.DEMO === '1';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function timestamp() {
  return new Date().toLocaleTimeString('pt-BR');
}

function createJobState(accountId, originId, destinationId) {
  return {
    id: crypto.randomUUID(),
    accountId,
    originId,
    destinationId,
    status: 'running',
    progress: 0,
    phase: 'Iniciando clonagem...',
    logs: [],
    result: null,
    startedAt: new Date().toISOString(),
    completedAt: null,
  };
}

function jobKey(jobId) {
  return `zunder:job:${jobId}`;
}

async function saveJob(job) {
  if (blobStore) {
    await blobStore.set(jobKey(job.id), JSON.stringify(job), { ex: JOB_TTL_SECONDS });
    return;
  }
  jobs.set(job.id, job);
}

async function loadJob(jobId) {
  if (blobStore) {
    const raw = await blobStore.get(jobKey(jobId));
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return jobs.get(jobId) || null;
}

export async function getJob(jobId, accountId) {
  const job = await loadJob(jobId);
  if (!job || job.accountId !== accountId) return null;
  return {
    id: job.id,
    status: job.status,
    progress: job.progress,
    phase: job.phase,
    logs: job.logs,
    result: job.result,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
  };
}

async function reserveActive(accountId, jobId) {
  if (blobStore) {
    const key = `zunder:active:${accountId}`;
    const existing = await blobStore.get(key);
    if (existing) {
      const active = await loadJob(existing);
      if (active?.status === 'running') return false;
      await blobStore.del(key);
    }
    await blobStore.set(key, jobId, { ex: ACTIVE_TTL_SECONDS });
    return true;
  }
  const current = activeByAccount.get(accountId);
  if (current && jobs.get(current)?.status === 'running') return false;
  activeByAccount.set(accountId, jobId);
  return true;
}

async function releaseActive(accountId, jobId) {
  if (blobStore) {
    const key = `zunder:active:${accountId}`;
    if ((await blobStore.get(key)) === jobId) await blobStore.del(key);
    return;
  }
  if (activeByAccount.get(accountId) === jobId) activeByAccount.delete(accountId);
}

function startPersistence(job) {
  if (!blobStore) return async () => {};
  let stopped = false;
  let running = false;
  const timer = setInterval(async () => {
    if (stopped || running) return;
    running = true;
    try {
      await saveJob(job);
    } catch {}
    running = false;
  }, 750);
  timer.unref?.();
  return async () => {
    stopped = true;
    clearInterval(timer);
    try {
      await saveJob(job);
    } catch {}
  };
}

function cleanupJobs() {
  if (blobStore) return;
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (job.completedAt && now - new Date(job.completedAt).getTime() > JOB_TTL) {
      jobs.delete(id);
    }
  }
}

setInterval(cleanupJobs, 1000 * 60 * 10).unref();

function mapOverwrites(list, roleMap, originId, destinationId) {
  if (!Array.isArray(list)) return [];
  return list
    .map((overwrite) => {
      const type = Number(overwrite.type);
      if (type === 0 || overwrite.type === 'role') {
        const id = overwrite.id === originId ? destinationId : roleMap[overwrite.id];
        if (!id) return null;
        return {
          id,
          type: 0,
          allow: String(overwrite.allow ?? '0'),
          deny: String(overwrite.deny ?? '0'),
        };
      }
      if (type === 1 && overwrite.id) {
        return {
          id: overwrite.id,
          type: 1,
          allow: String(overwrite.allow ?? '0'),
          deny: String(overwrite.deny ?? '0'),
        };
      }
      return null;
    })
    .filter(Boolean);
}

async function requestJson(credential, path, options) {
  const response = await discordFetch(credential, path, options);
  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { response, body };
}

function demoChannels() {
  return [
    { id: '1001', name: 'INFORMAÇÕES', type: 4, position: 0, permission_overwrites: [] },
    { id: '1002', name: 'boas-vindas', type: 0, position: 1, parent_id: '1001', topic: 'Comece por aqui', permission_overwrites: [] },
    { id: '1003', name: 'anúncios', type: 0, position: 2, parent_id: '1001', topic: 'Novidades da comunidade', permission_overwrites: [] },
    { id: '1004', name: 'GERAL', type: 4, position: 3, permission_overwrites: [] },
    { id: '1005', name: 'conversa', type: 0, position: 4, parent_id: '1004', topic: 'Bate-papo geral', permission_overwrites: [] },
    { id: '1006', name: 'sugestões', type: 0, position: 5, parent_id: '1004', topic: 'Envie sua ideia', permission_overwrites: [] },
    { id: '1007', name: 'VOZ', type: 4, position: 6, permission_overwrites: [] },
    { id: '1008', name: 'Sala principal', type: 2, position: 7, parent_id: '1007', bitrate: 64000, user_limit: 0, permission_overwrites: [] },
    { id: '1009', name: 'Música', type: 2, position: 8, parent_id: '1007', bitrate: 96000, user_limit: 12, permission_overwrites: [] },
  ];
}

function demoRoles() {
  return [
    { id: '2001', name: 'Fundador', color: 0x8b5cf6, hoist: true, mentionable: true, permissions: '8', position: 5 },
    { id: '2002', name: 'Moderador', color: 0x22c55e, hoist: true, mentionable: true, permissions: '1099511627776', position: 4 },
    { id: '2003', name: 'Membro', color: 0x3b82f6, hoist: false, mentionable: true, permissions: '0', position: 3 },
    { id: '2004', name: 'Visitante', color: 0x94a3b8, hoist: false, mentionable: false, permissions: '0', position: 2 },
  ];
}

async function runDemo(job, options) {
  const step = async (ms) => {
    await sleep(ms);
  };
  const log = (context, message, type = 'info') => {
    job.logs.push({ context, message, type, timestamp: timestamp() });
    if (type === 'error') job.errors = (job.errors || 0) + 1;
  };
  job.errors = 0;
  let items = 0;

  job.phase = 'Obtendo canais...';
  log('BUSCAR', 'Obtendo canais do servidor de origem...', 'info');
  await step(120);
  log('BUSCAR', '9 canais encontrados', 'success');
  job.progress = 10;

  if (options.roles) {
    job.phase = 'Obtendo cargos...';
    log('BUSCAR', 'Obtendo cargos do servidor de origem...', 'info');
    await step(120);
    log('BUSCAR', '4 cargos encontrados', 'success');
  }
  job.progress = 20;

  job.phase = 'Limpando servidor destino...';
  log('LIMPEZA', 'Removendo canais existentes do servidor destino...', 'warning');
  await step(200);
  log('LIMPEZA', 'Canal removido: #antigo-geral', 'warning');
  log('LIMPEZA', 'Canal removido: #antigo-voz', 'warning');
  job.progress = 40;

  if (options.roles) {
    job.phase = 'Limpando cargos...';
    log('CARGOS', 'Removendo cargos existentes do servidor destino...', 'warning');
    await step(160);
    log('CARGOS', 'Cargo removido: Antigo membro', 'warning');
    job.phase = 'Copiando cargos...';
    log('CARGOS', 'Criando novos cargos...', 'info');
    for (const role of demoRoles()) {
      await step(80);
      items += 1;
      log('CARGOS', `Cargo criado: ${role.name}`, 'success');
    }
  }
  job.progress = 60;

  if (options.categories) {
    job.phase = 'Criando categorias...';
    log('CANAIS', 'Criando categorias...', 'info');
    for (const category of demoChannels().filter((channel) => channel.type === 4)) {
      await step(70);
      items += 1;
      log('CANAIS', `Categoria criada: ${category.name}`, 'success');
    }
  }
  job.progress = 80;

  if (options.channels) {
    job.phase = 'Criando canais...';
    log('CANAIS', 'Criando canais...', 'info');
    for (const channel of demoChannels().filter((channel) => channel.type !== 4)) {
      await step(70);
      items += 1;
      log('CANAIS', `Canal criado: #${channel.name}`, 'success');
    }
  }

  if (options.branding) {
    job.phase = 'Aplicando identidade visual no destino…';
    await step(150);
    items += 1;
    log('SERVIDOR', 'Identidade visual aplicada no destino.', 'success');
  }

  job.progress = 100;
  job.phase = 'Gerando o modelo do servidor de destino…';
  log('ENCERRADO', 'Execução encerrada. Consulte os registros para ver o resultado de cada etapa.', 'info');
  await step(180);
  job.templateCode = 'zunderdemo';
  job.result = { items, errors: job.errors || 0, templateCode: 'zunderdemo', templateStatus: null };
  job.pendingStatus = 'finished';
  return { items, errors: job.errors || 0, templateCode: 'zunderdemo', templateStatus: null };
}

async function runClone(job, credential, originId, destinationId, options) {
  const log = (context, message, type = 'info') => {
    job.logs.push({ context, message, type, timestamp: timestamp() });
    if (type === 'error') job.errors = (job.errors || 0) + 1;
  };
  job.errors = 0;
  let items = 0;
  let errors = 0;
  const started = Date.now();
  let originGuild = null;
  let destinationGuild = null;

  try {
    job.phase = 'Obtendo canais...';
    log('BUSCAR', 'Obtendo canais do servidor de origem...', 'info');
    const channelsResponse = await requestJson(credential, `/guilds/${originId}/channels`);
    if (!channelsResponse.response.ok || !Array.isArray(channelsResponse.body)) {
      throw new Error('Sem permissão para acessar o servidor de origem');
    }
    const originChannels = channelsResponse.body;
    log('BUSCAR', `${originChannels.length} canais encontrados`, 'success');
    job.progress = 10;

    let originRoles = [];
    if (options.roles) {
      job.phase = 'Obtendo cargos...';
      log('BUSCAR', 'Obtendo cargos do servidor de origem...', 'info');
      const guildResponse = await requestJson(credential, `/guilds/${originId}`);
      if (guildResponse.response.ok) {
        originGuild = guildResponse.body;
        originRoles = (guildResponse.body?.roles || []).filter((role) => role.name !== '@everyone');
        log('BUSCAR', `${originRoles.length} cargos encontrados`, 'success');
      } else {
        log('ERRO', 'Falha ao consultar os cargos de origem.', 'error');
      }
    }

    job.progress = 20;
    job.phase = 'Limpando servidor destino...';
    log('LIMPEZA', 'Removendo canais existentes do servidor destino...', 'warning');
    const destinationChannels = await requestJson(credential, `/guilds/${destinationId}/channels`);
    if (destinationChannels.response.ok && Array.isArray(destinationChannels.body)) {
      for (const channel of destinationChannels.body) {
        try {
          const response = await requestJson(credential, `/channels/${channel.id}`, { method: 'DELETE' });
          if (!response.response.ok) throw new Error('Falha ao remover canal');
          log('LIMPEZA', `Canal removido: #${channel.name}`, 'warning');
          await sleep(WAIT_MS);
        } catch {
          log('ERRO', `Falha ao remover: #${channel.name}`, 'error');
        }
      }
    } else {
      log('ERRO', 'Falha ao consultar os canais de destino.', 'error');
    }
    job.progress = 40;

    const roleMap = { [originId]: destinationId };
    if (options.roles) {
      job.phase = 'Limpando cargos...';
      log('CARGOS', 'Removendo cargos existentes do servidor destino...', 'warning');
      try {
        const destGuildResponse = await requestJson(credential, `/guilds/${destinationId}`);
        if (destGuildResponse.response.ok) {
          destinationGuild = destGuildResponse.body;
          const roles = (destGuildResponse.body?.roles || []).filter((role) => role.name !== '@everyone');
          for (const role of roles) {
            try {
              const response = await requestJson(credential, `/guilds/${destinationId}/roles/${role.id}`, {
                method: 'DELETE',
              });
              if (response.response.ok) {
                log('CARGOS', `Cargo removido: ${role.name}`, 'warning');
              } else {
                log(
                  'ERRO',
                  response.response.status === 403
                    ? `Sem permissão para deletar cargo: ${role.name}`
                    : `Falha ao deletar cargo: ${role.name} (HTTP ${response.response.status})`,
                  'error',
                );
              }
              await sleep(WAIT_MS);
            } catch (error) {
              log('ERRO', `Erro ao deletar cargo ${role.name}: ${error.message}`, 'error');
            }
          }
        }
      } catch (error) {
        log('ERRO', `Erro ao buscar cargos do servidor destino: ${error.message}`, 'error');
      }

      if (originRoles.length > 0) {
        job.phase = 'Copiando cargos...';
        log('CARGOS', 'Criando novos cargos...', 'info');
        const sortedRoles = [...originRoles].sort((a, b) => b.position - a.position);
        for (const role of sortedRoles) {
          try {
            const body = {
              name: role.name,
              color: options.roleAppearance ? role.color : undefined,
              hoist: options.roleAppearance ? role.hoist : undefined,
              mentionable: role.mentionable,
              permissions: options.permissions ? role.permissions : undefined,
            };
            const response = await requestJson(credential, `/guilds/${destinationId}/roles`, {
              method: 'POST',
              body: JSON.stringify(body),
            });
            if (response.response.ok) {
              roleMap[role.id] = response.body.id;
              items += 1;
              log('CARGOS', `Cargo criado: ${role.name}`, 'success');
            } else {
              log(
                'ERRO',
                response.response.status === 403
                  ? `Sem permissão para criar cargo: ${role.name}`
                  : `Falha ao criar cargo: ${role.name} (HTTP ${response.response.status})`,
                'error',
              );
            }
            await sleep(WAIT_MS);
          } catch (error) {
            log('ERRO', `Erro ao criar cargo ${role.name}: ${error.message}`, 'error');
          }
        }
      }
    }
    job.progress = 60;

    const categoryMap = {};
    if (options.categories) {
      job.phase = 'Criando categorias...';
      log('CANAIS', 'Criando categorias...', 'info');
      const categories = originChannels
        .filter((channel) => channel.type === 4)
        .sort((a, b) => a.position - b.position);
      for (const category of categories) {
        try {
          const body = {
            name: category.name,
            type: 4,
            position: category.position,
            permission_overwrites: options.permissions
              ? mapOverwrites(category.permission_overwrites, roleMap, originId, destinationId)
              : undefined,
          };
          const response = await requestJson(credential, `/guilds/${destinationId}/channels`, {
            method: 'POST',
            body: JSON.stringify(body),
          });
          if (response.response.ok) {
            categoryMap[category.id] = response.body.id;
            items += 1;
            log('CANAIS', `Categoria criada: ${category.name}`, 'success');
          } else {
            log('ERRO', `Falha ao criar categoria: ${category.name}`, 'error');
          }
          await sleep(WAIT_MS);
        } catch {
          log('ERRO', `Falha ao criar categoria: ${category.name}`, 'error');
        }
      }
    }
    job.progress = 80;

    if (options.channels) {
      job.phase = 'Criando canais...';
      log('CANAIS', 'Criando canais...', 'info');
      const channels = originChannels
        .filter((channel) => channel.type !== 4)
        .sort((a, b) => a.position - b.position);
      for (let index = 0; index < channels.length; index += 1) {
        const channel = channels[index];
        try {
          const body = {
            name: channel.name,
            type: channel.type,
            position: channel.position,
            topic: (options.topics && channel.topic) || undefined,
            nsfw: channel.nsfw || false,
            rate_limit_per_user: options.slowmode ? channel.rate_limit_per_user || 0 : undefined,
          };
          if (channel.parent_id && categoryMap[channel.parent_id]) {
            body.parent_id = categoryMap[channel.parent_id];
          }
          if (channel.type === 2 && options.voice) {
            body.bitrate = channel.bitrate || 64000;
            body.user_limit = channel.user_limit || 0;
          }
          if (options.permissions) {
            body.permission_overwrites = mapOverwrites(
              channel.permission_overwrites,
              roleMap,
              originId,
              destinationId,
            );
          }
          const response = await requestJson(credential, `/guilds/${destinationId}/channels`, {
            method: 'POST',
            body: JSON.stringify(body),
          });
          if (response.response.ok) {
            items += 1;
            log('CANAIS', `Canal criado: #${channel.name}`, 'success');
          } else {
            log(
              'ERRO',
              response.response.status === 403
                ? `Sem permissão para criar canal: #${channel.name}`
                : `Falha ao criar canal: #${channel.name} (HTTP ${response.response.status})`,
              'error',
            );
          }
          await sleep(WAIT_MS);
        } catch (error) {
          log('ERRO', `Falha ao criar canal: #${channel.name} - ${error.message}`, 'error');
        }
        job.progress = 80 + Math.floor((index / Math.max(1, channels.length)) * 20);
      }
    }

    if (options.branding) {
      job.phase = 'Aplicando identidade visual no destino…';
      const origin = originGuild || (await fetchGuild(credential, originId));
      if (origin) {
        const body = { name: options.customName?.trim() || origin.name };
        const icon = origin.icon;
        if (icon && /^(a_)?[a-f0-9]{32}$/i.test(icon) && /^\d{1,20}$/.test(origin.id)) {
          try {
            const imageResponse = await fetch(guildIconUrl(origin, 256, 'png'), {
              credentials: 'omit',
              signal: AbortSignal.timeout(8000),
            });
            if (!imageResponse.ok) throw new Error();
            const contentType = imageResponse.headers.get('content-type') || '';
            const blob = Buffer.from(await imageResponse.arrayBuffer());
            if (!/^image\/png(?:;|$)/i.test(contentType) || blob.length > 1024 * 1024) throw new Error();
            body.icon = `data:image/png;base64,${blob.toString('base64')}`;
          } catch {
            log('ERRO', 'Não foi possível carregar o ícone do servidor de origem.', 'error');
          }
        }
        try {
          const response = await requestJson(credential, `/guilds/${destinationId}`, {
            method: 'PATCH',
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(8000),
          });
          if (!response.response.ok) throw new Error(`HTTP ${response.response.status}`);
          items += 1;
          log('SERVIDOR', 'Identidade visual aplicada no destino.', 'success');
        } catch {
          log('ERRO', 'Não foi possível aplicar a identidade visual no destino.', 'error');
        }
      }
    }

    job.progress = 100;
    job.phase = 'Gerando o modelo do servidor de destino…';
    log('ENCERRADO', 'Execução encerrada. Consulte os registros para ver o resultado de cada etapa.', 'info');

    let templateCode = null;
    let templateStatus = null;
    try {
      templateCode = await createGuildTemplate(credential, destinationId);
    } catch (error) {
      templateStatus = error.status === 409
        ? 'O destino tem um modelo desatualizado. Sincronize o modelo no Discord.'
        : 'Modelo indisponível. Verifique a configuração do bot e a permissão Gerenciar servidor no destino.';
    }

    errors = job.errors || 0;
    const outcome = templateCode ? 'finished' : 'finished';
    job.result = { items, errors, templateCode, templateStatus };
    job.pendingStatus = outcome;
    return {
      items,
      errors,
      templateCode,
      templateStatus,
      elapsed: Date.now() - started,
      originGuild,
      destinationGuild,
    };
  } catch (error) {
    job.logs.push({
      context: 'ERRO',
      message: error.message || 'Falha na clonagem. Verifique permissões.',
      type: 'error',
      timestamp: timestamp(),
    });
    job.errors = (job.errors || 0) + 1;
    job.result = { items, errors: job.errors };
    job.pendingStatus = 'failed';
    job.phase = '';
    throw error;
  }
}

export async function createGuildTemplate(credential, guildId) {
  const token = process.env.DISCORD_BOT_TOKEN || credential;
  const response = await discordFetch(token, `/guilds/${guildId}/templates`, {
    method: 'POST',
    body: JSON.stringify({ name: 'Zunder Apps' }),
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (response.status === 409) {
    const error = new Error('Template desatualizado');
    error.status = 409;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(`Modelo indisponível (HTTP ${response.status})`);
    error.status = response.status;
    throw error;
  }
  if (typeof body?.code !== 'string' || !/^[a-z0-9]{1,64}$/i.test(body.code)) {
    throw new Error('Código de modelo inválido');
  }
  return body.code;
}

export async function startClone({ accountId, credential, originId, destinationId, options, demo, originGuild, destinationGuild }) {
  if (!/^\d{1,20}$/.test(String(originId)) || !/^\d{1,20}$/.test(String(destinationId))) {
    const error = new Error('Servidores inválidos.');
    error.status = 400;
    throw error;
  }
  if (originId === destinationId) {
    const error = new Error('Servidor de origem e destino não podem ser iguais!');
    error.status = 400;
    throw error;
  }
  if (!options.channels && !options.roles && !options.categories) {
    const error = new Error('Selecione canais, categorias ou cargos para copiar.');
    error.status = 400;
    throw error;
  }
  if (options.branding && options.customName !== null && String(options.customName).trim().length < 2) {
    const error = new Error('Informe um nome personalizado com pelo menos 2 caracteres.');
    error.status = 400;
    throw error;
  }
  const job = createJobState(accountId, String(originId), String(destinationId));
  job.originName = originGuild?.name || String(originId);
  job.destinationName = destinationGuild?.name || String(destinationId);
  job.originIcon = guildIconUrl(originGuild || {}, 64);
  job.destinationIcon = guildIconUrl(destinationGuild || {}, 64);
  await saveJob(job);
  if (!(await reserveActive(accountId, job.id))) {
    if (blobStore) await blobStore.del(jobKey(job.id));
    else jobs.delete(job.id);
    const error = new Error('Já existe uma clonagem em andamento nesta conta.');
    error.status = 409;
    throw error;
  }
  const stopPersistence = startPersistence(job);

  const finish = (async () => {
    try {
      if (demo) await runDemo(job, options);
      else await runClone(job, credential, String(originId), String(destinationId), options);
    } catch {
      job.errors = job.errors || 1;
    } finally {
      const finalStatus = job.pendingStatus || (job.errors ? 'failed' : 'finished');
      job.completedAt = new Date().toISOString();
      if (job.progress < 100 && finalStatus === 'failed') job.progress = Math.max(job.progress, 0);
      const entry = {
        id: job.id,
        origin: job.originName || originId,
        destination: job.destinationName || destinationId,
        originIcon: job.originIcon || null,
        destinationIcon: job.destinationIcon || null,
        status: finalStatus === 'finished'
          ? (job.errors > 0 ? 'Concluída com erros' : 'Concluída')
          : 'Interrompida',
        errors: job.errors || 0,
        logs: job.logs,
        copiedItems: job.result?.items || 0,
        templateCode: job.result?.templateCode || null,
        templateStatus: job.result?.templateStatus || null,
        date: new Date().toISOString(),
      };
      try {
        await addHistory(accountId, entry);
      } catch {}
      job.status = finalStatus;
      await releaseActive(accountId, job.id);
      await stopPersistence();
    }
  })().catch(() => {});

  if (process.env.VERCEL) {
    try {
      const { waitUntil } = await import('@vercel/functions');
      waitUntil(finish);
    } catch {}
  }

  return { jobId: job.id };
}


export { DEMO };
