# YT Studio AutoFiller Pro

Extensão para Google Chrome (Manifest V3) que preenche automaticamente os campos de upload no **YouTube Studio** usando **JSON** ou um formulário manual recolhível (**Campos de configuração**), com suporte a Thumbnail, Monetização, Adequação para publicidade e Programação de data/hora. Extensão criada por um menino de 12 anos + Claude 👍.

## Como Instalar no Google Chrome

1. Acesse a aba **[Releases](../../releases/latest)** e baixe o arquivo **`yt-studio-autofiller-v1.0.0.zip`**.
2. **Extraia (descompacte)** o arquivo `.zip` em uma pasta fixa no seu computador (não apague essa pasta depois de instalar).
3. No Google Chrome, abra **`chrome://extensions`**.
4. Ative a opção **Modo do desenvolvedor** (canto superior direito).
5. Clique em **Carregar sem compactação** (*Load unpacked*).
6. Selecione a pasta extraída (a pasta que contém o arquivo `manifest.json`).

## Como Usar

1. Acesse `https://studio.youtube.com`.
2. Clique no ícone da extensão para abrir o **Painel Lateral (Side Panel)**.
3. No YouTube Studio, abra a janela de upload de vídeo (**Criar > Enviar vídeos**).
4. Cole seu JSON (ou preencha na aba **Campos de configuração**), escolha a thumbnail se desejar e clique em **Preencher YouTube Studio**.
5. Ao chegar na etapa **Visibilidade**, revise os dados e finalize clicando manualmente em **Salvar / Publicar**.

### Exemplo de JSON

```json
{
  "titulo": "receba bora bill",
  "descricao": "\"escola, escola. escola é linda\"....",
  "tags": [
    "até",
    "amanhã",
    "camarada professora"
  ],
  "monetizacao": "ativado",
  "adequacao_publicidade": true,
  "visibilidade": {
    "tipo": "programado",
    "data": "2026-12-16",
    "hora": "16:28"
  }
}
```
