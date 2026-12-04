# Ritmo

Teleprompter local para leitura de arquivos EPUB.

## Executar

Requer Node.js 20.19+ ou 22.12+.

```sh
npm install
npm run dev
```

Abra o endereço indicado pelo Vite, clique em **Abrir EPUB** e escolha seu livro.

## Controles

- **Espaço:** iniciar ou pausar a rolagem.
- **Setas para cima/baixo:** aumentar ou diminuir a velocidade.
- **Page Up/Page Down:** navegar entre capítulos.
- Os controles no topo do leitor ajustam rolagem, velocidade, tamanho da letra, tema e largura do texto.

Os arquivos EPUB são lidos localmente no navegador. Preferências e posição de leitura são guardadas neste dispositivo.

## Biblioteca local

Todo livro aberto (do computador ou do Google Drive) é convertido uma vez e guardado no IndexedDB do navegador. Na tela **Biblioteca** ele abre de novo na hora, sem internet e sem login. Livros do Drive são identificados pelo ID do arquivo e pela data de modificação: se o arquivo mudar no Drive, a nova versão substitui a antiga ao ser aberta.

O app pede ao navegador armazenamento persistente (`navigator.storage.persist()`) para que a biblioteca não seja apagada quando faltar espaço. O botão **Limpar biblioteca** apaga todos os livros guardados (a posição de leitura de cada livro continua salva).

## Google Drive

O botão **Drive** só aparece quando o build recebe `VITE_GOOGLE_CLIENT_ID` e `VITE_GOOGLE_API_KEY`. Segurança:

- O login usa o escopo `drive.file`: o app só acessa os arquivos que você escolher no seletor do Google, nunca o Drive inteiro.
- O token de acesso fica apenas na memória da aba. Ao recarregar a página ele some, e o Google pede para entrar de novo (os livros já guardados continuam abrindo sem login).
- A chave de API fica pública no JavaScript do site (isso é normal para o Picker), por isso ela precisa ser restrita por site e por API, como explicado abaixo.
- O site publicado tem uma Content Security Policy que só libera o próprio domínio e os domínios do Google usados no login, no seletor e na API do Drive.

### Criar as credenciais no Google Cloud

1. Acesse <https://console.cloud.google.com/>, clique no seletor de projetos no topo e em **Novo projeto**. Dê um nome (por exemplo `ritmo`) e crie.
2. Com o projeto selecionado, abra **APIs e serviços → Biblioteca**. Procure e ative a **Google Drive API**. Volte, procure e ative a **Google Picker API**.
3. Abra **APIs e serviços → Tela de permissão OAuth** (em algumas contas aparece como **Google Auth Platform → Branding**):
   - Tipo de usuário: **Externo**.
   - Preencha nome do app (`Ritmo`), e-mail de suporte e e-mail de contato do desenvolvedor.
   - Em **Acesso a dados / Escopos**, adicione `https://www.googleapis.com/auth/drive.file`. Esse escopo não é sensível, então não exige verificação do Google.
   - Em **Público / Usuários de teste**, adicione o seu e-mail enquanto o app estiver em modo de teste. Para outras pessoas usarem, clique em **Publicar app**.
4. Abra **APIs e serviços → Credenciais → Criar credenciais → ID do cliente OAuth**:
   - Tipo de aplicativo: **Aplicativo da Web**. Nome: `Ritmo web`.
   - **Origens JavaScript autorizadas**: adicione `https://ritmo.uniii.com.br` e, para testar no computador, `http://localhost:5173`.
   - **URIs de redirecionamento autorizados**: deixe vazio (o login usa pop-up).
   - Clique em **Criar** e copie o **ID do cliente** (termina em `.apps.googleusercontent.com`).
5. Ainda em **Credenciais**, clique em **Criar credenciais → Chave de API** e copie a chave. Depois clique em **Editar chave de API** (ou no nome da chave):
   - **Restrições do aplicativo**: escolha **Sites** e adicione `https://ritmo.uniii.com.br/*` e `http://localhost:5173/*`.
   - **Restrições de API**: escolha **Restringir chave** e marque só **Google Picker API** e **Google Drive API**.
   - Salve. A restrição pode levar alguns minutos para valer.

### Usar as credenciais no computador

Crie um arquivo `.env.local` na raiz do projeto (ele já está no `.gitignore`):

```sh
VITE_GOOGLE_CLIENT_ID=123456789-abc.apps.googleusercontent.com
VITE_GOOGLE_API_KEY=AIza...
```

Rode `npm run dev` e abra `http://localhost:5173`.

### Usar as credenciais no GitHub Pages

1. No repositório do GitHub, abra **Settings → Secrets and variables → Actions**.
2. Clique em **New repository secret** e crie `VITE_GOOGLE_CLIENT_ID` com o ID do cliente.
3. Crie outro secret `VITE_GOOGLE_API_KEY` com a chave de API.
4. Faça um push para `main` ou rode o workflow manualmente em **Actions → Deploy to GitHub Pages → Run workflow**.

O workflow passa esses secrets para o build. Os valores acabam no JavaScript público do site (é assim que o login e o Picker funcionam no navegador); a proteção vem das origens autorizadas do cliente OAuth e das restrições da chave.

Opcional: `VITE_GOOGLE_APP_ID` define o número do projeto do Google Cloud usado pelo Picker. Se não for informado, o app usa o número que aparece no início do ID do cliente, que é o mesmo.

## Publicar no GitHub Pages

O workflow em `.github/workflows/deploy.yml` compila e publica o app ao enviar alterações para `main` (ou ao executar manualmente o workflow em **Actions**).

Na primeira publicação, abra **Settings → Pages** no repositório e selecione **GitHub Actions** como fonte de publicação. Sem domínio personalizado, o build configura automaticamente o caminho base para `https://<usuario>.github.io/<repositorio>/`. Com um arquivo `CNAME` na raiz do projeto, os assets são publicados na raiz do domínio personalizado.
