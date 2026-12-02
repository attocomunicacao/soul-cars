# Especificação do Carrossel (Layout 06) — peça de referência

Medidas na arte de **1080 × 1440** (exportação em 2× = 2160 × 2880). A referência é a peça
"CRONOS 2024 · DRIVE 1.0 MANUAL · ● BAIXO KM" da Soul Cars (3:4). As medidas abaixo são as que
estão em `layout6.css` (variáveis `--c6-*`).

## Faixas

| Faixa | y | Altura | Fundo |
|---|---|---|---|
| Friso | 0–104 | 104 | Preto `#0c0c0c → #1b1817`, brilho à direita; 4 filetes cobre inclinados −32° em x 650–740 |
| Cabeçalho | 104–432 | 328 | Off-white `#f6f1ed → #e9e1db` |
| Cartões | 432–628 | 196 | 3 trapézios com vãos claros |
| Foto | 628–1226 | 598 | Estúdio: parede clara, horizonte suave, palco elíptico iluminado |
| Rodapé | 1226–1440 | 214 | Cobre + filete preto à esquerda; contatos; bloco preto com chevron e logo |

## Tipografia

- Família: **Barlow Condensed**. Títulos e valores: **ExtraBold Italic 800** + `skewX(-3deg)`.
  Rótulos dos cartões: SemiBold 600 reto, 29 px, `letter-spacing 1.5px`.
  Contatos: Montserrat 400, até 27 px.
- **Título**: modelo (cobre) + ano (preto `#0b0b0b`) numa linha, `gap 0.2em`, margem esquerda
  60 px, largura útil 960 px, corpo 230 → 90 px (o maior que couber). Topo da caixa: 30 px dentro
  do cabeçalho, `line-height` 200 px.
- **Cobre do modelo**: degradê vertical com faixa especular —
  `#9a6238 0% · #c8875a 22% · #ecc29c 44% · #d39a6c 58% · #a96a3e 80% · #7e4a28 100%`.
- **Versão**: até 58 px, topo 240 px no cabeçalho (≈30 px de respiro até os cartões); largura
  960 px sem marcador, ou até o marcador.
- **Marcador** (diferencial): bolinha cobre 22 px + texto 40 px, alinhado a 70 px da direita.

## Cartões (trapézios, inclinação de 68 px em 196)

| Cartão | Polígono | Fundo | Valor |
|---|---|---|---|
| Preço | (0,0) (446,0) (378,196) (0,196) | Preto | "R$ 76.900,00" em cobre claro, até 80 px, caixa x 22–382 |
| Combustível | (452,0) (764,0) (696,196) (384,196) | Cobre acetinado | preto, até 92 px, caixa x 442–704 |
| Câmbio | (770,0) (1080,0) (1080,196) (702,196) | Cinza claro | preto, até 82 px, caixa x 752–1052 |

Rótulo a 28 px do topo, filete de 2 px a 70 px, valor de 82 a 174 px.

## Carro

- Caixa útil: x 40–1040, y 30 até 44 px acima do rodapé (linha de piso comum às 3 peças).
- Pose pela caixa opaca do recorte: largura/altura < 1,3 → frente/traseira, largura máx. 670 px
  (~62%); senão 3/4 ou lateral, largura máx. 940 px. Altura máx. 510 px em todas.
- Frente/traseira: nivelada (giro automático pela simetria) e com o **eixo de simetria** (grade,
  logotipo, placa) no centro da arte, x = 540 — não o centro da caixa, que a perspectiva desloca.
- 3/4 e lateral: centralizado pela caixa opaca; pé no piso; sombra de contato sob os pneus (ou piso real da foto
  original de mesma numeração, recortado em elipse).

## Rodapé

Cobre (0,0)(150,0)(36,214)(0,214) + filete preto de 7 px; contatos a x 175, linhas a 30/82/134 px,
ícones cobre `#96704d` 34 px; bloco preto a partir de x 560 com chevron em (478,112); logo a x 600
(símbolo 124 × 115, marca 261 × 65).
