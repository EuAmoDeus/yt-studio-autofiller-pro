<p align="center">
  <img src="docs/icon.png" alt="Ícone do YT Studio AutoFiller Pro" width="360">
</p>


# YT Studio AutoFiller Pro

Extensão para Google Chrome que preenche o envio de vídeos no YouTube Studio a partir de um JSON ou de um formulário no painel lateral.

<p align="center">
  <img src="docs/painel.png" alt="Painel lateral do YT Studio AutoFiller Pro" width="360">
</p>

## Recursos

- Preenche título, descrição, tags, thumbnail, monetização e visibilidade (público, não listado, privado ou programado)
- Faz a etapa de adequação para publicidade quando a monetização está ativada
- Aceita JSON ou os "Campos de configuração", sempre sincronizados
- Mostra uma prévia ao vivo do vídeo, com arrastar e soltar para a thumbnail
- Usa horário em 24h e mostra o registro de cada etapa, com opção de cancelar
- Nunca clica em "Publicar" ou "Salvar": a revisão final é sua

## Instalação

1. Baixe o `.zip` mais recente em **Releases** e extraia.
2. Abra `chrome://extensions` e ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e selecione a pasta que contém o `manifest.json`.

Requer Chrome 116 ou mais recente.

## Como usar

1. No YouTube Studio, abra o envio do vídeo (**Criar → Enviar vídeos**).
2. Clique no ícone da extensão para abrir o painel lateral.
3. Cole um JSON ou preencha os **Campos de configuração**.
4. Escolha a thumbnail.
5. Clique em **Preencher YouTube Studio** e espere o registro terminar.
6. Revise tudo no Studio e publique ou programe.

## Exemplo de JSON

```json
{
  "titulo": "5 Ferramentas de IA Gratuitas que Você Precisa Conhecer",
  "descricao": "Neste vídeo eu mostro 5 ferramentas de IA gratuitas.\n\nInscreva-se no canal!",
  "tags": ["inteligência artificial", "ferramentas de ia", "tecnologia"],
  "monetizacao": "desativado",
  "visibilidade": {
    "tipo": "programado",
    "data": "2027-01-10",
    "hora": "18:00"
  }
}
```

| Campo | Obrigatório | Valores |
|---|---|---|
| `titulo` | Sim | Texto de até 100 caracteres |
| `descricao` | Não | Texto de até 5000 caracteres |
| `tags` | Não | Lista ou texto separado por vírgulas (até 500 caracteres) |
| `monetizacao` | Não | `"ativado"`, `"desativado"` ou `""` (não mexer) |
| `visibilidade` | Não | `"publico"`, `"nao listado"`, `"privado"` ou o bloco `programado` |

A data programada precisa estar no futuro. A thumbnail não vai no JSON: escolha-a pelo painel.

## Avisos

- Com a monetização ativada, a extensão marca **"Nenhuma das opções"** e envia a classificação. Isso é uma declaração sua sobre o conteúdo. Se o vídeo tiver linguagem forte, violência ou temas sensíveis, use `"monetizacao": ""` e preencha essas etapas manualmente.
- A extensão não responde à pergunta sobre conteúdo para crianças. Defina um padrão no canal ou marque antes de executar.
- Na edição de vídeos já enviados, só título, descrição, tags e thumbnail são preenchidos.
- Mudanças no layout do YouTube Studio podem exigir atualização da extensão.

## Privacidade

A extensão não envia dados a servidores próprios ou de terceiros. O rascunho do JSON fica salvo no seu navegador, e o conteúdo vai apenas para o YouTube Studio.

## Licença

Código sob a licença [MIT](LICENSE). As fontes Figtree e Bricolage Grotesque têm licenças próprias, incluídas na pasta `fonts`.

---

Projeto independente, sem vínculo com o YouTube ou o Google.
