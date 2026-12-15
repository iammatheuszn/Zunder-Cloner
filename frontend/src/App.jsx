import React, { useEffect, useState } from 'react';
import { api } from './lib/api.js';
import { Landing } from './components/Landing.jsx';
import { Login } from './components/Login.jsx';
import { Panel } from './components/Panel.jsx';

function loginErrorMessage(error, restoring = false) {
  if (!error) return 'Erro de conexão. Verifique e tente novamente.';
  if (error.code === 'invalid_credential') {
    return restoring
      ? 'Não foi possível usar a credencial salva. Digite uma credencial válida para reconectar.'
      : 'Credencial inválida ou expirada. Confira e tente novamente.';
  }
  if (error.code === 'too_many_attempts') {
    return 'Muitas tentativas de conexão. Aguarde alguns minutos e tente novamente.';
  }
  if (error.code === 'account_not_found') {
    return 'Ainda não há um login salvo para esta conta. Conecte-se uma vez com a opção de salvar marcada.';
  }
  if (error.code === 'discord_unavailable') {
    return 'Erro de conexão com o Discord. Verifique e tente novamente.';
  }
  return error.message || 'Erro de conexão. Verifique e tente novamente.';
}

export default function App() {
  const [view, setView] = useState('landing');
  const [accounts, setAccounts] = useState([]);
  const [session, setSession] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onExpired = () => {
      setSession(null);
      setError('Sua sessão expirou. Conecte-se novamente.');
    };
    window.addEventListener('zunder:auth-expired', onExpired);
    return () => window.removeEventListener('zunder:auth-expired', onExpired);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [accountsResult, sessionResult] = await Promise.allSettled([
        api.accounts(),
        api.session(),
      ]);
      if (cancelled) return;
      if (accountsResult.status === 'fulfilled') {
        setAccounts(accountsResult.value.accounts || []);
      }
      if (sessionResult.status === 'fulfilled' && sessionResult.value.authenticated) {
        setSession({
          profile: sessionResult.value.profile,
          guilds: sessionResult.value.guilds,
          history: sessionResult.value.history,
          metrics: sessionResult.value.metrics,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const applySession = (payload) => {
    setSession({
      profile: payload.profile,
      guilds: payload.guilds,
      history: payload.history,
      metrics: payload.metrics,
    });
    if (Array.isArray(payload.accounts)) setAccounts(payload.accounts);
  };

  const login = async (credential, save) => {
    if (connecting) return;
    setConnecting(true);
    setError('');
    try {
      const result = await api.login(credential, save);
      applySession(result);
      setView('panel');
    } catch (requestError) {
      setError(loginErrorMessage(requestError));
    } finally {
      setConnecting(false);
    }
  };

  const restore = async (account) => {
    if (connecting) return;
    setConnecting(true);
    setError('');
    try {
      const result = await api.restore(account.id);
      applySession(result);
    } catch (requestError) {
      setError(loginErrorMessage(requestError, true));
      if (requestError.code === 'invalid_credential' || requestError.code === 'account_not_found') {
        try {
          const latest = await api.accounts();
          setAccounts(latest.accounts || []);
        } catch {
          setAccounts((current) => current.filter((item) => item.id !== account.id));
        }
      }
    } finally {
      setConnecting(false);
    }
  };

  const removeAccount = async (account) => {
    setError('');
    try {
      await api.removeAccount(account.id);
      setAccounts((current) => current.filter((item) => item.id !== account.id));
      if (session?.profile.id === account.id) setSession(null);
    } catch (requestError) {
      setError(loginErrorMessage(requestError));
    }
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {}
    setSession(null);
    setError('');
    try {
      const latest = await api.accounts();
      setAccounts(latest.accounts || []);
    } catch {}
  };

  const clearData = async () => {
    await api.clearAccounts();
    setSession(null);
    setAccounts([]);
    setError('');
  };

  if (view === 'landing') {
    return <Landing onOpenPanel={() => setView('panel')} />;
  }

  if (!session) {
    return (
      <Login
        accounts={accounts}
        connecting={connecting}
        error={error}
        onLogin={login}
        onRestore={restore}
        onRemoveAccount={removeAccount}
        onBack={() => {
          setView('landing');
          setError('');
        }}
        onClearData={clearData}
      />
    );
  }

  return (
    <Panel
      profile={session.profile}
      guilds={session.guilds}
      history={session.history}
      metrics={session.metrics}
      onLogout={logout}
    />
  );
}
