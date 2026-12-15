# Zunder Cloner

Recriação do Zunder Cloner em React + Node. A interface segue o site original; Discord, clonagem e exportação rodam no backend.

Site publicado: **https://zunder-cloner.vercel.app** (produção sem modo demo).

## Recursos

- Landing, login e painel com as 9 abas
- Clonagem de canais, categorias, cargos e permissões
- Exportação de emojis, logo/banner e páginas em ZIP
- Histórico de clonagens, temas e layout mobile
- Modo demo opcional, apenas para desenvolvimento local

## Requisitos

- Node.js 20 ou superior
- npm 10 ou superior

## Instalação

```bash
git clone https://github.com/iammatheuszn/Zunder-Cloner.git
cd Zunder-Cloner
npm install
```

## Desenvolvimento

```bash
npm run dev
```

O frontend fica em `http://127.0.0.1:5600` e a API em `http://127.0.0.1:5601`.

Para abrir o modo demo, inicie com `DEMO=1` e entre usando `demo` no campo de credencial. A produção na Vercel não define essa variável.

PowerShell:

```powershell
$env:DEMO="1"; npm run dev
```

## Conta real

Sem o modo demo, o login usa o token da conta Discord. O token fica no backend, não volta para o navegador e, se você marcar para salvar o login, é gravado criptografado no armazenamento privado do backend.

O modo demo não interfere no login real: qualquer credencial diferente de `demo` é validada direto no Discord.

## Produção

```bash
npm run build
npm start
```

O Express serve o React e a API na mesma porta, por padrão `http://127.0.0.1:5601`.

## Vercel

O projeto está conectado ao repositório no GitHub e publica em `main`. Para enviar uma nova versão:

```bash
git push origin main
```

Para publicar manualmente pela CLI:

```bash
npx vercel --prod
```

Na Vercel, configure `SESSION_SECRET`, `COOKIE_SECURE=1` e `ENABLE_HSTS=1`. A persistência de sessões, cofre, histórico e jobs usa um Vercel Blob privado (`BLOB_STORE_ID`). Não defina `DEMO=1` em produção.

## Configuração

- `PORT`: porta do backend e do site (padrão `5601`)
- `HOST`: interface de escuta (padrão `127.0.0.1`)
- `DEMO`: `1` ativa a conta demo
- `DATA_DIR`: pasta do cofre e do histórico local (padrão `backend/data`)
- `BLOB_STORE_ID`: ativa a persistência na Vercel Blob
- `APP_ORIGIN`: origem pública usada na validação de escrita
- `COOKIE_SECURE`: `1` envia cookies apenas por HTTPS
- `ENABLE_HSTS`: `1` ativa o HSTS
- `DISCORD_BOT_TOKEN`: opcional, usado para criar o modelo do servidor no fim da clonagem

## Segurança

- Token do Discord apenas no backend, com criptografia AES-256-GCM quando salvo
- Cookie de sessão `HttpOnly` e `SameSite=Lax`
- CSP, bloqueio de iframe, `nosniff` e limite de tentativas
- Exportação de site apenas em HTTPS na porta 443, com bloqueio de IPs privados e proteção contra DNS rebinding
- `backend/data`, `node_modules`, o build e os arquivos `.env` ficam fora do Git

Se for publicar, use HTTPS, defina `APP_ORIGIN`, `COOKIE_SECURE=1` e `ENABLE_HSTS=1`.

## Aviso

Automatizar uma conta de usuário (selfbot) viola os Termos de Serviço do Discord e pode resultar em banimento. Prefira token de bot. Nunca use o token de outra pessoa e clone apenas servidores que você administra ou tem autorização para copiar.

Este projeto não tem vínculo com o site original.
