# Zunder Cloner

Versão web do Zunder Cloner, com React no front e Node no back. A interface segue o site original; login, clonagem e exportações rodam no servidor.

Site: https://zunder-cloner.vercel.app

## O que tem

- Login com o token da conta Discord.
- Clonagem de canais, categorias, cargos e permissões.
- Exportação de emojis, logo, banner e páginas em ZIP.
- Histórico das clonagens.
- Layout que funciona no celular.
- Modo demo local, sem precisar de uma conta real.

## Rodando

Node 20 ou superior e npm 10 ou superior.

```bash
git clone https://github.com/iammatheuszn/Zunder-Cloner.git
cd Zunder-Cloner
npm install
npm run dev
```

O frontend abre em `http://127.0.0.1:5600` e a API em `http://127.0.0.1:5601`.

Para testar o modo demo:

```powershell
$env:DEMO="1"; npm run dev
```

Depois entre com `demo` no campo de credencial. Em produção, essa variável não é definida.

## Conta real

O token é validado no backend e não volta para o navegador. Se você marcar para salvar o login, ele é gravado criptografado no armazenamento privado do backend.

O modo demo não muda o login real. Qualquer credencial diferente de `demo` vai direto para o Discord.

## Configuração

As variáveis mais importantes:

```text
PORT=5601
HOST=127.0.0.1
DEMO=0
DATA_DIR=backend/data
BLOB_STORE_ID=
APP_ORIGIN=
COOKIE_SECURE=0
ENABLE_HSTS=0
DISCORD_BOT_TOKEN=
```

`DISCORD_BOT_TOKEN` é opcional. Ele é usado para criar o modelo do servidor no fim da clonagem.

Na Vercel, configure `SESSION_SECRET`, `COOKIE_SECURE=1`, `ENABLE_HSTS=1` e `BLOB_STORE_ID`. A persistência de sessões, cofre, histórico e jobs usa um Vercel Blob privado. Não ligue `DEMO=1` em produção.

## Build

```bash
npm run build
npm start
```

O Express serve o React e a API na mesma porta. Por padrão, `http://127.0.0.1:5601`.

Para publicar pela CLI:

```bash
npx vercel --prod
```

## Segurança

O token fica só no backend. Quando salvo, usa AES-256-GCM. A sessão usa cookie `HttpOnly` e `SameSite=Lax`, e o projeto inclui CSP, bloqueio de iframe, `nosniff` e limite de tentativas.

A exportação de site só funciona em HTTPS na porta 443, com bloqueio de IPs privados e proteção contra DNS rebinding.

`backend/data`, `node_modules`, o build e os arquivos `.env` ficam fora do Git.

## Aviso

Automatizar conta de usuário (selfbot) vai contra os Termos do Discord e pode dar banimento. Prefira token de bot. Nunca use o token de outra pessoa e clone apenas servidores que você administra ou tem autorização para copiar.

Este projeto não tem vínculo com o site original.
