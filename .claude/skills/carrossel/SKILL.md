---
name: carrossel
description: Responsável único pelo Carrossel (Layout 06, três peças 1080 × 1440 com as fotos 1, 2 e 4) do editor de criativos. Use quando o usuário pedir para melhorar, corrigir, comparar ou ajustar o carrossel — tipografia, título/ano, versão, cartões de preço/combustível/câmbio, enquadramento e tamanho do carro, piso/sombra, rodapé — ou colar uma peça do carrossel ao lado de uma referência. Não use para o Tráfego pago (Layout 4), vídeo ou outras telas.
---

# /carrossel — motor de edição do Carrossel (Layout 06)

O carrossel tem que sair igual à **peça de referência da Soul Cars** (Cronos 2024, 3:4), descrita
medida a medida em [`references/spec.md`](references/spec.md). As três peças (fotos 1, 2 e 4)
usam a mesma grade; só o carro muda.

## Escopo (só isto)

| Arquivo | Papel |
|---|---|
| `apps/desktop/src/renderer/public/creative-editor/layout6.css` | Grade e visual. Medidas nas variáveis `--c6-*` no topo de `#creative6`. |
| `apps/desktop/src/renderer/public/creative-editor/layout6.js` | Markup, ajuste de corpo (`fit`, título em linha única), `versaoSemRepetir`, `enquadrar` por pose, camadas de estúdio (`studioLayers`). |
| `creative-editor/assets/barlow.js` + `barlow-source.css` | Barlow Condensed embutida (ExtraBold Italic 800 é a do carrossel). |
| `apps/desktop/scripts/carousel-preview.cjs` | Prévia das 3 peças sem abrir o app. |
| `apps/desktop/scripts/smoke.cjs` (trecho do carrossel) | Confere 2160 × 2880 e a faixa da foto. |

Não mexa em `layout4.*`, `shadow.js`, `original-floor.js`, Studio, IPC ou motor Python. Se a
correção exigir isso, pare e explique ao usuário.

## Ciclo: renderizar → comparar → ajustar

1. **Renderizar** as três peças (dados fictícios por padrão; `--fotos` aponta para a pasta `FOTOS`
   de um carro com `1_sem_fundo.png`, `2_sem_fundo.png`, `4_sem_fundo.png` e, se houver, `1.jpeg`…
   para o piso real). Saída sempre no scratchpad, nunca no repositório:
   ```sh
   cd apps/desktop
   npx electron scripts/carousel-preview.cjs --fotos <raiz-de-dados>/ESTOQUE/<pasta>/FOTOS --out <scratchpad>/carrossel
   # textos: --titulo --ano --versao --cambio --valor --combustivel --diferencial ("" = sem)
   ```
   A saída avisa `TEXTO ESTOURANDO` quando algo não coube. **Ao terminar, abra a pasta no
   Explorer** (`explorer.exe "<pasta>"`) e passe o caminho completo: o usuário aprova olhando os
   arquivos.
2. **Comparar**: abra (Read) as PNGs e a referência que o usuário passar. Monte uma tabela
   *Referência × Atual × Correção* item a item, na ordem do `spec.md` (friso, título, versão,
   marcador, cartões, carro, rodapé).
3. **Ajustar**: primeiro as variáveis `--c6-*` e os seletores em `layout6.css`; só depois o JS.
   Mudou uma altura de faixa? Atualize também `ALTURA`/`ALTURA_FOTO` em `layout6.js`, o comentário
   de faixas no topo dos dois arquivos e o smoke.
4. **Repetir** até a tabela zerar. Teste sempre textos extremos (ver checklist).

## Checklist das 3 peças

- Modelo e ano na **mesma linha e no mesmo corpo**, separados só por um espaço (nada de ano
  preso à direita).
- Versão sem repetir o câmbio ("AT AUTOMÁTICO" → "AUTOMÁTICO"); nunca encosta nos cartões.
- Marcador "● TEXTO" só aparece com texto; sem diferencial, nada de bolinha solta.
- Nenhum valor invade o trapézio vizinho; os três rótulos têm filete.
- Frente/traseira **nivelada e centrada pela grade/logo/placa**: foto tirada torta é girada
  automaticamente (−4° a 4°, pela simetria do brilho e da silhueta) e o piso real gira junto;
  confira retrovisores, faróis e pneus na mesma altura e o logotipo no centro da arte. 3/4 e
  lateral não são giradas (a inclinação ali é perspectiva).
- Carro: frente/traseira ≤ 62% da largura, 3/4 e lateral ≤ 87%, mesma altura máxima e mesma linha
  de piso nas três peças; palco claro e sombra sob os pneus; sem halo ou pixels de fundo no recorte
  (se houver, o problema é o recorte da foto: avise o usuário, não "pinte" por cima).
- Casos extremos: "JEEP GRAND CHEROKEE 2019", versão longa, preço de 7 dígitos, sem diferencial.

## Validação

```sh
npm run lint && npm run typecheck && npm test && npm run format:check && npm run docs:check
npm run smoke -w apps/desktop   # exporta o carrossel e confere 2160 × 2880
```

Não afirme que passou sem rodar. Release: seção nova no `CHANGELOG.md`.

## Regras

- Fotos e PNGs de veículos reais nunca entram no git, em commits ou na skill; a referência é
  descrita em texto no `spec.md`.
- Só fontes livres (OFL) embutidas em `assets/`; nada de fonte carregada da internet em runtime.
- Itálico real da fonte + `skewX(-3deg)`; nunca itálico sintético.
