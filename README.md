# App do Transbordo — MM Inspeções

PWA instalável (GitHub Pages) + backend em Apps Script (conta da MM). Substitui o app "Fotos de carregamento".

## Estrutura
- `index.html`, `css/`, `js/`, `sw.js`, `manifest.json`, `icons/`: o app (GitHub Pages).
- `apps-script/`: o backend (Web App), publicado com `clasp`.
  - `Config.gs`: pastas dos clientes, tipos de foto, regras gerais e utilitários
  - `Base.gs`: planilha central **Base Transbordo** (Drive › APP TRANSBORDO)
  - `Drive.gs`: processos, pastas e fotos (mesmos nomes de arquivo do app atual)
  - `Planilha.gs`: leitura/gravação da aba **Estufagem** (colunas achadas pelo nome; PESO BALANÇA ignorada)
  - `Logica.gs`: cálculos, saldo de NF entre containers e processos, status
  - `Importacao.gs`: importação dos processos em andamento + relatório de divergências
  - `Estatisticas.gs`: intervalos entre conclusões e tela de gestor
  - `Api.gs`: API JSON (`doPost`)

## Regras principais
- P.BRUTO = soma dos P.LÍQUIDO das carretas · P.TOTAL = P.BRUTO + TARA REAL
- SALDO DA NF = saldo anterior − P.LÍQUIDO da carreta (saldo guardado por cliente, vale entre processos)
- NF encerrada: saldo 0 ok · positivo = alerta (JRF e Lwart só registram) · negativo = QUEBRA
- DRY sem lacre: até 100 kg da média dos lacrados = "pendente de lacração"; acima disso o operador responde (tela que trava o app)
- Processo só finaliza quando todos os tanks têm lacre + foto de lacre
- Lwart: campo produto por carreta, conferido contra o "TIPO DE PRODUTO" da Relação de Tanks
- Ticket de pesagem: só quando o operador pede (detalhe do container › Gerar ticket). A automação de tickets continua independente.

## Primeira instalação do backend
1. `apps-script/`: `clasp create`/`clasp push` (ou colar os arquivos num projeto novo).
2. Rodar `configurarBase()` uma vez (cria as abas e os PINs na Base Transbordo).
3. Rodar `importarLeitura()` e conferir as abas **Importação** e **Divergencias**.
4. Rodar `importarAplicar()`.
5. Implantar como App da Web (executar como: eu; acesso: qualquer pessoa) e colar a URL em `js/config.js`.
