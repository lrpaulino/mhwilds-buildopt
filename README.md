# MH Wilds Build Optimizer

Otimizador de builds para **Monster Hunter Wilds** baseado em **Programação Linear Inteira Mista (MILP)**. Dada uma arma, um amuleto opcional e uma lista de habilidades em ordem de prioridade, o sistema seleciona a combinação ótima de armaduras, amuleto e gemas, respeitando os encaixes disponíveis e os níveis máximos de cada habilidade. No [modo dano](#modo-dano-contra-monstro), ele procura a build de maior dano esperado contra um monstro escolhido e compara as melhores armas do tipo.

**Aplicação online:** [mhwilds.lpaulino.com](https://mhwilds.lpaulino.com/)

---

## Sumário

1. [Visão geral](#visão-geral)
2. [Funcionalidades](#funcionalidades)
3. [Arquitetura do pipeline](#arquitetura-do-pipeline)
4. [Formulação matemática](#formulação-matemática)
5. [Pós-processamento](#pós-processamento)
6. [Modo dano contra monstro](#modo-dano-contra-monstro)
7. [Instalação e uso](#instalação-e-uso)
8. [Formato dos dados](#formato-dos-dados)
9. [Hipóteses e limitações](#hipóteses-e-limitações)
10. [Extensões possíveis](#extensões-possíveis)

---

## Visão geral

Montar uma build em Monster Hunter Wilds é um problema combinatório. Cada uma das cinco peças de armadura (cabeça, peito, braços, cintura e pernas) possui dezenas de opções, cada peça tem encaixes de tamanhos distintos, e as gemas competem por esses encaixes. Avaliar todas as combinações por força bruta é inviável, e heurísticas gulosas não oferecem garantia de otimalidade.

Este projeto modela o problema como um MILP e o resolve com um solver exato. O resultado é uma build **comprovadamente ótima** segundo a hierarquia de prioridades informada pelo usuário.

Tudo roda no navegador: o modelo é resolvido pelo HiGHS compilado para WebAssembly, sem backend. O núcleo do projeto está em `src/lib/optimizer.ts`, na classe `BuildOptimizer`.

## Funcionalidades

- Otimização exata com garantia de otimalidade, via branch and bound.
- Priorização lexicográfica das habilidades: a primeira habilidade da lista sempre prevalece sobre as seguintes.
- Níveis mínimos opcionais por habilidade, tratados como restrições rígidas.
- Amuleto fixo ou escolhido automaticamente pelo otimizador.
- Controle de encaixes por tamanho, com distinção entre encaixes de arma e de armadura.
- Penalização de pontos excedentes acima do nível máximo, evitando desperdício de gemas.
- Rastreabilidade completa: cada ponto de habilidade da resposta informa sua origem (arma, armadura, amuleto ou gema).
- Atribuição concreta das gemas aos encaixes de cada peça.
- Solver HiGHS em WebAssembly, executado num Web Worker (chamado via Comlink): a página não trava durante a otimização.
- Otimização automática: cada mudança recalcula a build após 250 ms, mantendo o resultado anterior na tela com um indicador discreto.
- Site 100% estático, sem servidor de aplicação, instalável como PWA e funcional offline após a primeira visita.
- Configuração inteira no hash da URL (`#w=…&s=…`): o link da página compartilha a build.
- Configuração em três passos (Arma, Amuleto e Habilidades desejadas), cada um num accordion com o resumo da escolha visível no cabeçalho quando fechado.
- Seletor de armas com grade de tipos (sempre um tipo marcado, começando no Espadão), raridade exata (slider), filtro de elemento ou status, filtro de encaixes (até 3, com o nível mínimo escolhido num dropdown de ícones), busca por nome, elemento ou habilidade, e cartão com ataque, afinidade, elemento, encaixes, barra de fio (com o ganho do Artesanato listrado), árvore, detalhes do tipo (projétil, frasco, inseto, munições, revestimentos, melodias) e habilidades da arma.
- Busca única de habilidades (clique ou Enter adiciona) com tooltip da descrição completa, filtro por categoria e as habilidades que a arma e o amuleto fixo já garantem.
- Perfis de habilidades por tipo de arma: um **Sugerido**, montado a partir da arma escolhida (elemento ou status, afinidade, fio com Artesanato, frasco, munição principal), dois ou três perfis próprios do tipo (ex.: Lança Defensiva e Ofensiva; Duplas-lâminas com Esquiva, Fôlego e Rajada) e três gerais (Sobrevivência, Mobilidade, Conforto). A dica de cada perfil explica o motivo e lista as habilidades na ordem em que entram.
- Dados sempre atualizados: ao abrir, a página confere a versão no mhdb.io (`/version`). Se houver versão nova, baixa os catálogos direto da API, salva no IndexedDB e reotimiza; nas visitas seguintes, a cópia salva é usada se for mais nova que a do build.
- Lista de prioridades compacta, reordenável por arrastar e soltar (mouse, toque e teclado), com nível mínimo em `− N +`, descrição em tooltip, pontos já garantidos pela arma e amuleto, botão de limpar e animações de entrada, saída e reordenação.
- Amuleto opcional, recolhido por padrão, com botão para remover o escolhido.
- Travar peças de armadura ou o amuleto e excluir peças ou amuletos que o jogador não tem.
- Resultado com equipamentos em tabela compacta (gemas como ícones), habilidades com barra de nível e origem dos pontos em ícones, habilidades extras recolhidas e tooltips em habilidades, equipamentos (com as gemas sugeridas) e gemas. Em telas de toque, as dicas abrem com um toque (popover).
- Copiar a build como texto ou como link.
- Modo **Dano contra monstro**: hitzones de 34 monstros, pesos das partes, feridas, motion value e tempo ativo das skills condicionais editáveis, skills obrigatórias, busca com margem de otimalidade provada e tabela comparativa entre armas e perfis (físico, elemental).
- Layout em dois painéis com rolagem própria no desktop; abas "Configurar" e "Build" com resumo fixo no rodapé em telas estreitas.

## Arquitetura do pipeline

```mermaid
flowchart LR
    A["Entrada: arma, amuleto, habilidades por prioridade, niveis minimos"] --> B["Pre-processamento dos dados"]
    B --> C["Construcao do MILP em formato CPLEX LP"]
    C --> D["HiGHS (WebAssembly, Web Worker)"]
    D --> E["Solucao otima"]
    E --> F["Extracao de armaduras, amuleto e gemas"]
    F --> G["Atribuicao das gemas aos encaixes"]
    G --> H["Resumo de habilidades com origem dos pontos"]
```

O fluxo de uma chamada a `optimize` é:

1. **Pré-processamento**: o script `npm run data` filtra armaduras de alto rank e mantém apenas o rank mais alto de cada amuleto. O construtor indexa armas e amuletos por ID, converte as habilidades de cada item em mapas `skill_id → nível` e separa as gemas em gemas de arma e de armadura.
2. **Construção do modelo**: gera as variáveis de decisão, as restrições e a função objetivo como texto CPLEX LP. Um amuleto fixo entra como constante, assim como a arma.
3. **Resolução**: o HiGHS resolve o modelo com gap de otimalidade zero (`mip_rel_gap = 0`), pois o gap relativo padrão poderia deixar as prioridades mais baixas sem garantia de ótimo.
4. **Validação**: aceita apenas o status `Optimal`. Em qualquer outro caso, lança um erro sugerindo a redução dos níveis mínimos.
5. **Pós-processamento**: converte a solução numérica em uma build legível.

## Formulação matemática

### Conjuntos e parâmetros

| Símbolo | Descrição |
|---|---|
| $\mathcal{S}$ | Conjunto de habilidades |
| $L_s$ | Nível máximo da habilidade $s$ |
| $\mathcal{K}$ | Tipos de peça: cabeça, peito, braços, cintura e pernas |
| $\mathcal{A}_k$ | Peças de armadura de alto rank do tipo $k \in \mathcal{K}$ |
| $\mathcal{A}$ | União de todos os $\mathcal{A}_k$ |
| $\mathcal{C}$ | Amuletos disponíveis |
| $\mathcal{D}^W$, $\mathcal{D}^A$ | Gemas de arma e gemas de armadura |
| $T = (t_1, \dots, t_n)$ | Habilidades alvo, em ordem decrescente de prioridade |
| $m_s$ | Nível mínimo exigido para $s$ (opcional) |
| $\ell^{W}_s$ | Nível de $s$ fornecido nativamente pela arma escolhida |
| $\ell^{A}_{a,s}$ | Nível de $s$ fornecido pela peça $a$ |
| $\ell^{C}_{c,s}$ | Nível de $s$ fornecido pelo amuleto $c$ |
| $\ell^{D}_{d,s}$ | Nível de $s$ fornecido pela gema $d$ |
| $\kappa_d \in \{1,2,3\}$ | Tamanho da gema $d$ |
| $\mathrm{cap}^{W}_{\lambda}$ | Número de encaixes da arma com tamanho maior ou igual a $\lambda$ |
| $\mathrm{cap}_{\lambda}(a)$ | Número de encaixes da peça $a$ com tamanho maior ou igual a $\lambda$ |
| $\sigma_a$ | Soma dos tamanhos de todos os encaixes da peça $a$ |

A arma é um **dado de entrada**, e não uma variável de decisão. Seus encaixes e suas habilidades nativas entram no modelo como constantes.

### Variáveis de decisão

| Variável | Domínio | Significado |
|---|---|---|
| $x_a$ | $\{0,1\}$ | 1 se a peça $a \in \mathcal{A}$ é escolhida |
| $y_c$ | $\{0,1\}$ | 1 se o amuleto $c \in \mathcal{C}$ é escolhido |
| $u_d$ | $\mathbb{Z}_{\ge 0}$ | Quantidade de gemas $d \in \mathcal{D}^W$ engastadas na arma |
| $v_d$ | $\mathbb{Z}_{\ge 0}$ | Quantidade de gemas $d \in \mathcal{D}^A$ engastadas nas armaduras |
| $e_s$ | $[0, L_s]$ | Nível efetivo da habilidade $s$ (contínua) |
| $o_s$ | $\mathbb{R}_{\ge 0}$ | Excedente de pontos acima de $L_s$ (contínua) |

Apesar de $e_s$ e $o_s$ serem contínuas, todos os coeficientes do modelo são inteiros e os limites são inteiros, o que mantém os valores ótimos inteiros nos casos relevantes. A extração da solução arredonda os valores por segurança numérica.

### Nível bruto de habilidade

O nível bruto $r_s$ é a soma de todas as contribuições para a habilidade $s$. Ele é uma expressão linear nas variáveis de decisão:

$$
r_s = \ell^{W}_s + \sum_{a \in \mathcal{A}} \ell^{A}_{a,s}\, x_a + \sum_{c \in \mathcal{C}} \ell^{C}_{c,s}\, y_c + \sum_{d \in \mathcal{D}^W} \ell^{D}_{d,s}\, u_d + \sum_{d \in \mathcal{D}^A} \ell^{D}_{d,s}\, v_d
$$

### Restrições

**C1. Uma peça por tipo de armadura**

$$
\sum_{a \in \mathcal{A}_k} x_a = 1 \qquad \forall\, k \in \mathcal{K}
$$

**C2. Amuleto**

Quando o usuário não fixa um amuleto, no máximo um é escolhido:

$$
\sum_{c \in \mathcal{C}} y_c \le 1
$$

Quando o usuário fixa o amuleto $c^\ast$, o modelo impõe $y_{c^\ast} = 1$ e $y_c = 0$ para todo $c \neq c^\ast$.

**C3. Capacidade de encaixes da arma**

$$
\sum_{\substack{d \in \mathcal{D}^W \\ \kappa_d \ge \lambda}} u_d \le \mathrm{cap}^{W}_{\lambda} \qquad \forall\, \lambda \in \{1,2,3\}
$$

**C4. Capacidade de encaixes das armaduras**

$$
\sum_{\substack{d \in \mathcal{D}^A \\ \kappa_d \ge \lambda}} v_d \le \sum_{a \in \mathcal{A}} \mathrm{cap}_{\lambda}(a)\, x_a \qquad \forall\, \lambda \in \{1,2,3\}
$$

As restrições C3 e C4 formam uma família de desigualdades **aninhadas por tamanho**. Uma gema de tamanho $\kappa$ só pode ocupar encaixes de tamanho maior ou igual a $\kappa$, o que cria uma relação de compatibilidade em cadeia. Nesse tipo de estrutura, a condição de Hall se reduz exatamente aos três limiares $\lambda \in \{1,2,3\}$. Portanto, as desigualdades são **necessárias e suficientes** para que exista uma atribuição viável das gemas aos encaixes, sem a necessidade de variáveis binárias de atribuição gema por encaixe. Isso mantém o modelo compacto.

Como as gemas de armadura não possuem restrição por peça, os encaixes das cinco peças escolhidas são tratados como um único conjunto agregado.

**C5. Nível efetivo e teto da habilidade**

$$
0 \le e_s \le L_s \qquad\qquad e_s \le r_s \qquad\qquad \forall\, s \in \mathcal{S}
$$

Juntas, essas restrições representam $e_s \le \min(r_s, L_s)$. Como a função $\min$ é côncava e o objetivo maximiza $e_s$ com peso positivo, essa linearização é exata e dispensa variáveis binárias adicionais.

**C6. Nível mínimo exigido pelo usuário**

Para cada habilidade com mínimo definido e positivo:

$$
e_s \ge \min(m_s, L_s)
$$

O mínimo é limitado ao nível máximo da habilidade para evitar inviabilidade trivial. Combinada com C5, essa restrição força $r_s \ge \min(m_s, L_s)$. Se nenhuma build satisfizer todos os mínimos simultaneamente, o solver retorna inviabilidade e a aplicação lança um `Error` explicativo.

**C7. Excedente de pontos**

$$
o_s \ge r_s - L_s \qquad\qquad o_s \ge 0 \qquad\qquad \forall\, s \in \mathcal{S}
$$

Como $o_s$ é penalizado na função objetivo, ele assume o valor $\max(0,\, r_s - L_s)$ no ótimo.

### Função objetivo

$$
\max \;\; \underbrace{\sum_{i=1}^{n} 8^{\,n-i}\, e_{t_i}}_{\text{(I) prioridades}} \;+\; \underbrace{0{,}01 \sum_{t \in T} \sum_{a \in \mathcal{A}} \ell^{A}_{a,t}\, x_a}_{\text{(II) habilidades nativas}} \;+\; \underbrace{0{,}001 \Big( \sum_{a \in \mathcal{A}} \sigma_a\, x_a - \sum_{d \in \mathcal{D}^A} \kappa_d\, v_d \Big)}_{\text{(III) encaixes livres}} \;-\; \underbrace{0{,}005 \sum_{s \in \mathcal{S}} o_s}_{\text{(IV) excedente}}
$$

| Termo | Peso | Papel |
|---|---|---|
| (I) Prioridades | $8^{n-i}$ por nível | Objetivo principal. Impõe a ordem de prioridade informada |
| (II) Nativas | 0,01 por nível | Desempate. Prefere peças que já trazem a habilidade alvo, poupando encaixes |
| (III) Encaixes livres | 0,001 por unidade de tamanho | Desempate. Prefere builds que deixam encaixes de armadura sobrando |
| (IV) Excedente | 0,005 por ponto | Penalidade. Evita gastar recursos em pontos acima do nível máximo |

### Por que a base 8

O termo (I) implementa uma **otimização lexicográfica aproximada por escalarização**. Com $n$ habilidades alvo, a habilidade de prioridade $i$ recebe peso $8^{n-i}$. Assumindo nível máximo de até 7 (valor padrão adotado no código para habilidades sem teto definido), o ganho máximo possível em todas as habilidades de prioridade inferior a $i$ é:

$$
7 \sum_{j=i+1}^{n} 8^{\,n-j} = 7 \cdot \frac{8^{\,n-i} - 1}{7} = 8^{\,n-i} - 1 < 8^{\,n-i}
$$

Ou seja, **um único nível adicional em uma habilidade de prioridade $i$ vale mais do que qualquer combinação de ganhos nas habilidades menos prioritárias**. Esse é o comportamento lexicográfico desejado, obtido com uma única passada do solver, sem resolver $n$ problemas sequenciais.

Para três habilidades alvo, por exemplo, os pesos são 64, 8 e 1.

Os termos (II), (III) e (IV) usam coeficientes ordens de grandeza menores que o peso de um nível da habilidade menos prioritária. Eles atuam apenas como critérios de desempate e não competem com o objetivo principal.

### Papel de cada termo secundário

- **Nativas (II):** duas builds podem atingir o mesmo nível via gemas ou via peças. A preferência por peças nativas libera encaixes, o que torna a build mais flexível.
- **Encaixes livres (III):** o termo mede a capacidade total de encaixes das peças escolhidas menos o tamanho das gemas de armadura usadas. É uma proxy para folga de encaixes e também desestimula o uso de gemas sem benefício.
- **Excedente (IV):** sem essa penalidade, gemas que apenas geram pontos acima do teto seriam neutras para o objetivo, e o solver poderia usá-las sem necessidade. A penalidade é aplicada a todas as habilidades, não apenas às alvo.

### Natureza do problema

Todas as expressões são lineares, com variáveis binárias, inteiras e contínuas, o que caracteriza um MILP. O problema generaliza variantes do problema da mochila multidimensional e é NP-difícil em geral. Na prática, a estrutura do modelo (apenas cinco restrições de atribuição, capacidades aninhadas e coeficientes pequenos) é favorável ao branch and bound, e as instâncias são resolvidas rapidamente.

## Pós-processamento

Após a resolução, o solver informa **quantas** gemas de cada tipo usar, mas não **onde** colocá-las. A atribuição concreta é feita por um algoritmo *best fit decreasing*:

1. As gemas são ordenadas por tamanho, da maior para a menor.
2. Cada gema é colocada no **menor encaixe livre** que a comporte.
3. Para armaduras, os encaixes das cinco peças formam um único conjunto de candidatos.

Graças à estrutura aninhada das restrições C3 e C4, esse procedimento sempre encontra uma atribuição viável quando o solver retorna uma solução. Ele também preserva os encaixes maiores para as gemas que realmente precisam deles.

Em seguida, o sistema monta o resumo de habilidades, que contém:

- nível efetivo, nível bruto, nível máximo e excedente;
- nível mínimo exigido, quando definido;
- indicação de habilidade alvo, com sua posição de prioridade;
- lista de origens dos pontos (arma, armadura, amuleto ou gema), com o nível de cada contribuição.

As habilidades são ordenadas por: alvo atingida, alvo não atingida, extra obtida. Dentro de cada grupo, vale a prioridade informada, depois o nível e por fim o nome.

## Modo dano contra monstro

Além do modo "Habilidades desejadas", o app tem um segundo modo: **qual build dá mais dano contra este monstro**. O usuário escolhe o monstro e o tipo de arma (só corpo a corpo). O sistema testa as melhores armas do tipo e devolve uma tabela que compara dano físico, elemental e total, com as skills de dano de cada build.

```mermaid
flowchart LR
    A["Monstro: hitzones por parte"] --> B["Pesos das partes, feridas, MV, tempos ativos"]
    B --> C["Motor de dano esperado (damage.ts)"]
    C --> D["Busca A: MILP com pesos de ganho marginal"]
    D --> E["Margem: MILP exato do dano (damageModel.ts)"]
    E --> F["Tabela comparativa"]
```

### Entradas

| Entrada | Padrão | Observação |
|---|---|---|
| Monstro | — | 34 monstros grandes, com hitzones por parte (dados do mhdb). |
| Peso de cada parte | 50/30/20 nas três partes com maior hitzone físico (corte ou impacto, conforme a arma) | Editável. O dano é a média ponderada das partes. |
| Golpes em feridas | 30% | Golpes em ferida contam como ponto fraco e recebem o extra de feridas da Exploração de Fraqueza. |
| Golpe de referência (MV) | Um valor genérico por tipo de arma (ex.: Espadão 100, Espada Longa 30, Martelo 50) | Editável. Escala o físico e muda a proporção físico/elemental. |
| Tempo ativo das condicionais | Tabela abaixo | Editável por skill. |
| Armas testadas | As 5 do tipo com mais dano usando só as próprias skills (até 12) | Ou só a arma escolhida. |
| Skills obrigatórias | Nenhuma | A lista do modo antigo vira restrição: cada skill precisa chegar ao nível mínimo (1, se não marcado). |

Tudo vai para o hash da URL (`#m=d&k=…&mo=…&pw=…&mv=…&wr=…&up=…&n=…&fw=1`). Links do modo habilidades continuam iguais.

### Fórmula do dano esperado

Para cada parte *p* com peso *w<sub>p</sub>*, por golpe:

```text
bruto      = ataque exibido ÷ multiplicador da arma × (1 + % de ataque) + ataque fixo
elemento   = (elemento exibido × (1 + % elemental) + fixo elemental) ÷ 10

físico_p    = bruto × MV/100 × hitzone_p × fio_bruto × crítico_p × (Olho da Mente, se hitzone_p < 45)
elemental_p = elemento × hitzone_elemental_p × fio_elemental × crítico_elemental_p

crítico     = 1 + a × (multiplicador − 1)   se a ≥ 0 (multiplicador 1,25; com Reforço Crítico 1,28 a 1,40)
            = 1 + a × 0,25                  se a < 0 (crítico negativo: ×0,75)
crítico_elemental = 1 + max(a, 0) × (Elemento Crítico − 1)

dano = Σ w_p (físico_p + elemental_p) ÷ Σ w_p
```

*a* é a afinidade limitada a [−100%, 100%]. Em ponto fraco (hitzone físico ≥ 45) soma o bônus da Exploração de Fraqueza; em ferida, soma também o bônus de feridas. A fração de golpes em ferida mistura as duas situações.

- **Multiplicadores de ataque:** Espadão 4,8 · Espada Longa 3,3 · Espada e Escudo e Duplas-lâminas 1,4 · Martelo 5,2 · Berrante 4,2 · Lança e Lançarma 2,3 · Transmachado 3,5 · Lâmina Dínamo 3,6 · Glaive Inseto 3,1.
- **Fio** (vermelho → roxo): bruto 0,50 / 0,75 / 1,00 / 1,05 / 1,20 / 1,32 / 1,39; elemento 0,25 / 0,50 / 0,75 / 1,00 / 1,0625 / 1,15 / 1,25. Conta a cor máxima, com os níveis de Artesanato aplicados na ordem da arma.
- **Condicionais:** entram pela média, como bônus × fração de tempo ativo.

### Tabela de efeitos

Valores tirados dos textos de cada nível no mhdb.io (pt-BR), em `SKILL_EFFECTS` (`src/lib/damage.ts`).

| Skill | Efeito por nível | Tempo ativo padrão |
|---|---|---|
| Reforço de Ataque | +3/5/7/8/9 de ataque, +0/0/0/2/4% | sempre |
| Olho Crítico | +4/8/12/16/20% de afinidade | sempre |
| Reforço Crítico | crítico ×1,28/1,31/1,34/1,37/1,40 | sempre |
| Exploração de Fraqueza | +5/10/15/20/30% em ponto fraco; +3/5/10/15/20% a mais em feridas | sempre |
| Artesanato | +10 pontos de fio por nível | sempre |
| Ataque de Fogo/Água/Raio/Gelo/Dragão | +40/50/60 de elemento, +0/10/20% | sempre (só no elemento da arma) |
| Elemento Crítico ⚠ | crítico elemental ×1,05/1,10/1,15 | sempre |
| Olho da Mente ⚠ | +10/15/30% contra partes duras (hitzone < 45) | sempre |
| Agitador | +4/8/12/16/20 de ataque, +3/5/7/10/15% | 60% |
| Poder Latente | +10/20/30/40/50% | 40% |
| Poder Máximo | +10/20/30% | 80% |
| Desempenho Máximo | +3/6/10/15/20 | 70% |
| Contraofensiva | +10/15/25 | 30% |
| Onda de Adrenalina | +10/15/20/25/30 | 40% |
| Indignação | +5/10/15/20/25 | 20% |
| Heroísmo, Investida, Bloqueio Ofensivo, Emboscada, Antivírus | conforme o texto | 0% (situacionais) |
| Força de Doshaguma (conjunto) | +10/+25 com 2/4 peças | 30% |
| Vigor de Xu Wu (conjunto) | +15/+30 com 2/4 peças | 30% |

⚠ Valores estimados: o texto do jogo só diz "aumenta pouco/aumenta/aumenta muito" (Elemento Crítico) e não define o limiar de "parte dura" (Olho da Mente). A tela avisa isso abaixo da tabela.

### Otimização: estratégia A + margem

O dano é não linear nos níveis (produto de bruto, crítico e fio). A busca tem duas etapas por arma (`src/lib/damageSearch.ts`):

1. **Heurística (estratégia A).** Cinco perfis de partida: sem skills, físico, crítico, elemental e equilibrado. De cada um, o MILP do otimizador recebe como objetivo o **ganho marginal de dano** de cada nível de cada skill naquele ponto (variáveis binárias `g{skill}_{nível}` = "nível ≥ n"). A build encontrada vira o novo ponto, e o ciclo se repete enquanto o dano real subir (até 6 rodadas). As skills obrigatórias e as travas valem como restrições.
2. **Margem (modelo exato).** `src/lib/damageModel.ts` escreve o dano esperado inteiro como MILP, sem aproximação. Produtos entre binárias e variáveis contínuas limitadas viram `z ≤ Y`, `z ≤ Y_max·g`, que é exato porque o modelo maximiza com coeficientes positivos. O teto de afinidade (`u ≤ a`, `u ≤ 1`) e a afinidade negativa (separação `a = a⁺ − a⁻` com uma binária de sinal) também são exatos. O modelo parte da melhor build da etapa 1 (warm start) e roda por até 10 s. O limite superior provado pelo HiGHS (`mip_dual_bound`) dá a margem: com folga zero, a build é **ótima comprovada**; sem isso, a tabela mostra "no máximo X% abaixo do ótimo". Se o modelo exato achar build melhor, ela substitui a da etapa 1.

Num teste com 72 casos (6 monstros × 6 tipos de arma × 2 armas, metade com Abafadores 3 obrigatório), a etapa 1 levou 0,95 s em média e a margem 0,8 s (máximo 2,8 s). As 72 builds saíram ótimas comprovadas, e o objetivo do modelo exato bateu com o motor de dano em todos os casos (diferença ≤ 10⁻¹²).

### Tabela comparativa

As linhas são: **Melhor geral**; **Foco físico** e **Foco elemental** (variações até 10% abaixo da melhor, que mudam a fatia física em mais de 2 pontos percentuais e que nenhuma outra linha já cobre com mais dano); e **Melhor com &lt;arma&gt;** para cada outra arma testada. Clicar numa linha mostra a build completa (equipamentos, gemas, skills de dano, skills obrigatórias e o resto), com as mesmas ações de travar e excluir do modo antigo.

### Ficha de loadout

O botão **Ficha** de cada linha (ou **Ver ficha** no detalhe) abre a build num modal, organizado em blocos, com os dados estruturados antes do texto:

1. **Resumo:** frase automática (arquétipo, arma, monstro, dano e divisão físico/elemental) e números de total, físico, elemental, distância da melhor e otimalidade.
2. **Arma:** imagem com a aura do elemento (clicar amplia dentro da ficha), ataque, afinidade, elemento, fio, skills e gemas da arma.
3. **Stats efetivos:** ataque exibido e real, afinidade fora de ponto fraco, em ponto fraco e em ferida, crítico e crítico médio, elemento, fio e golpe, mais o dano por golpe em cada parte com peso.
4. **Armadura e amuleto:** grade de cartões com skills e gemas de cada peça.
5. **Matriz de skills:** pontos de cada skill por origem (arma, cada peça, amuleto, gemas) e o nível final.
6. **Gemas e encaixes:** gemas agrupadas e encaixes livres por tamanho.
7. **Bônus de conjunto:** efeito ativo e o próximo nível de cada conjunto ou grupo.
8. **Trade-offs:** dano perdido sem cada skill, faixa de dano com as condicionais desligadas e ligadas, peso de cada grupo (bruto, crítico, elemento), encaixes gastos em skills sem dano e pontos desperdiçados.
9. **Descrição e notas:** texto gerado a partir dos números acima e um campo de notas livre, salvo no navegador por build (`src/lib/loadout.ts` monta os dados e o texto).

## Instalação e uso

O site é estático: os dados do jogo vêm de um JSON gerado no build, e o MILP é resolvido no próprio navegador pelo [HiGHS](https://highs.dev/) compilado para WebAssembly ([`highs`](https://www.npmjs.com/package/highs)), dentro de um Web Worker. Não há servidor de aplicação.

### Requisitos

- Node.js 20 ou superior

```bash
git clone https://github.com/<usuario>/<repositorio>.git
cd <repositorio>
npm install
npm run dev          # servidor de desenvolvimento em http://localhost:5173
```

Os testes de ponta a ponta usam o Chromium do Playwright, instalado uma vez com `npx playwright install chromium`.

### Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento do Vite |
| `npm run build` | Gera o site estático em `dist/` |
| `npm run preview` | Serve o conteúdo de `dist/` localmente |
| `npm run check` | Checagem de tipos (`svelte-check`) |
| `npm test` | Testes unitários e de componente (Vitest) |
| `npm run test:unit` | Só os unitários: paridade com o otimizador Python original, travas, exclusões, hash da URL e níveis base |
| `npm run test:component` | Só os de componente (Testing Library + jsdom): lista de prioridades e filtros de arma |
| `npm run test:e2e` | Testes de ponta a ponta (Playwright, desktop e celular) com varredura de acessibilidade (axe-core); gera o build e sobe o preview sozinho |
| `npm run lint` | ESLint (TypeScript e Svelte) |
| `npm run format` | Formata o código com Prettier |
| `npm run data` | Baixa os catálogos do [mhdb.io](https://wilds.mhdb.io) e regrava `public/data/gamedata.json` (Node 22.18+, que roda o TypeScript direto) |

O arquivo `public/data/gamedata.json` fica versionado, para que o build não dependa da API externa e a página abra sem esperar a rede. O script e a atualização automática no navegador usam a mesma transformação (`src/lib/gamedata.ts`), então rodar `npm run data` só serve para atualizar a cópia que vai no build.

### Publicação

O conteúdo de `dist/` pode ser servido por qualquer hospedagem estática (Cloudflare Pages, GitHub Pages, Netlify etc.). O build usa caminhos relativos, então também funciona em subpastas. O único requisito é servir `.wasm` com o tipo `application/wasm`, o que essas plataformas já fazem. O build também gera o service worker (`sw.js`) e o `manifest.webmanifest` do PWA.

### Estrutura

```text
scripts/fetch-data.ts            gera public/data/gamedata.json com src/lib/gamedata.ts
public/data/gamedata.json        catálogos usados pelo app, com monstros e hitzones (~570 KB)
public/assets/icons/             ícones (armas, habilidades, equipamentos, elementos, status, encaixes, atributos, app)
src/lib/optimizer.ts             BuildOptimizer: modelo MILP, solução e pós-processamento
src/lib/solver.worker.ts         Web Worker que carrega o HiGHS e expõe o otimizador via Comlink
src/lib/solver.ts                cria o worker e devolve a API remota
src/lib/build.svelte.ts          estado único da configuração (arma, amuleto, habilidades, travas, exclusões)
src/lib/buildHash.ts             (de)serialização da configuração para o hash da URL
src/lib/gamedata.ts              download e transformação dos catálogos do mhdb.io, versão e fio com Artesanato
src/lib/dataStore.ts             dados no navegador: arquivo do build ou cópia no IndexedDB, conferência de versão
src/lib/profiles.ts              perfis de habilidades (sugerido, por tipo de arma e gerais)
src/lib/types.ts                 tipos dos dados, da requisição e da resposta
src/lib/damage.ts                motor de dano esperado e tabela de efeitos das skills
src/lib/damageModel.ts           MILP exato do dano (limite superior provado)
src/lib/damageSearch.ts          busca da build de maior dano: estratégia A + margem
src/lib/damageMode.ts            configurações do modo dano, armas candidatas e linhas da tabela comparativa
src/lib/loadout.ts               ficha de loadout: stats efetivos, matriz, encaixes, conjuntos, trade-offs e descrição
src/styles/tokens.css            tokens de design (cores, fontes, espaços, raios)
src/styles/base.css              reset e botões primitivos
src/components/ui/               Panel (com modo accordion), SearchSelect (Combobox) e Tip (Tooltip, ou Popover no toque)
src/components/                  WeaponPicker, SlotLevelSelect, SharpnessBar, SkillPicker, PriorityList, Results,
                                 MonsterPanel, UptimePanel, DamageResults e LoadoutSheet (modo dano)
src/App.svelte                   layout, abas, auto-otimização e sincronização com a URL
tests/unit/                      testes unitários (Vitest, Node)
tests/components/                testes de componente (Vitest, jsdom, Testing Library)
tests/e2e/                       testes de ponta a ponta e de acessibilidade (Playwright, axe-core)
```

### Bibliotecas

| Biblioteca | Uso |
|---|---|
| [Svelte 5](https://svelte.dev) + [Vite](https://vite.dev) | Interface e build |
| [highs](https://www.npmjs.com/package/highs) | Solver MILP em WebAssembly |
| [Comlink](https://github.com/GoogleChromeLabs/comlink) | Chamadas ao Web Worker como funções assíncronas |
| [Bits UI](https://bits-ui.com) | Componentes acessíveis: Accordion, Combobox, Select, Slider, Tooltip, Popover, Tabs, Collapsible e ToggleGroup |
| [svelte-dnd-action](https://github.com/isaacHagoel/svelte-dnd-action) | Arrastar e soltar com suporte a toque e teclado; as animações da lista são as do Svelte (`animate:flip` e transições) |
| [Lucide](https://lucide.dev) (`@lucide/svelte`) | Ícones dos controles |
| [idb-keyval](https://github.com/jakearchibald/idb-keyval) | Cópia dos dados atualizados no IndexedDB |
| [Fuse.js](https://www.fusejs.io) | Busca aproximada quando a busca exata não encontra nada |
| [vite-plugin-pwa](https://vite-pwa-org.netlify.app) | Service worker e manifest |
| [Vitest](https://vitest.dev) + [Testing Library](https://testing-library.com/docs/svelte-testing-library/intro) | Testes unitários e de componente |
| [Playwright](https://playwright.dev) + [axe-core](https://github.com/dequelabs/axe-core-npm) | Testes de ponta a ponta e de acessibilidade (WCAG 2.1 AA) |
| ESLint, Prettier | Lint e formatação |

### Uso programático

`BuildOptimizer` não depende do navegador e pode ser usado no Node:

```ts
import loadHighs from 'highs';
import { BuildOptimizer } from './src/lib/optimizer.ts';

const highs = await loadHighs();
const optimizer = new BuildOptimizer(gameData); // conteúdo de gamedata.json

const build = optimizer.optimize(highs, {
  weaponId: 101,
  charmId: null,                       // null deixa o otimizador escolher o amuleto
  targets: [                           // a ordem define a prioridade
    { id: 12, minLevel: 4 },           // exige pelo menos nível 4
    { id: 7, minLevel: null },
    { id: 31, minLevel: null },
  ],
  lockedArmor: [10],                   // opcional: peças obrigatórias (uma por tipo)
  excludedArmor: [11, 12],             // opcional: peças proibidas
  excludedCharms: [5],                 // opcional: amuletos proibidos
});

for (const s of build.skills) console.log(s.name, s.level, '/', s.maxLevel);
```

`optimize` lança `Error` para arma ou amuleto inexistente, lista de habilidades vazia, duas peças travadas do mesmo tipo ou modelo inviável com os mínimos, travas e exclusões informados. O método `buildModel(req)` devolve o modelo em formato CPLEX LP, útil para inspeção ou para resolvê-lo em outro solver.

## Formato dos dados

`gamedata.json` guarda apenas os campos usados pelo otimizador. Habilidades de itens são pares `[id da habilidade, nível]`.

```jsonc
{
  "schema": 4,                                  // formato do arquivo (DATA_SCHEMA)
  "version": "2026-04-15T01:28:18+00:00",       // versão no mhdb.io (GET /version)
  "source": "https://wilds.mhdb.io/pt-BR",
  "fetchedAt": "2026-12-08T00:36:00.000Z",
  "skills":      [{ "id": 1, "name": "Reforço de Ataque", "description": "...", "iconKind": "attack", "maxLevel": 5 }],
  "weapons":     [{ "id": 101, "name": "Arma Y", "kind": "great-sword", "rarity": 8, "attack": 1152, "affinity": 5,
                   "specials": [{ "type": "fire", "value": 300, "hidden": false }], "slots": [2, 1], "skills": [[7, 1]],
                   "series": "Rathian",
                   "sharpness": [40, 80, 30, 120, 40, 40, 0],   // vermelho … roxo (armas de corte)
                   "handicraft": [5],                           // níveis de Artesanato a partir da última cor
                   // conforme o tipo: shell, phial, kinsectLevel, ammo, specialAmmo, coatings, songs
                 }],
  "armor":       [{ "id": 10, "name": "Peça X", "kind": "head", "slots": [3, 1], "skills": [[1, 2]] }],
  "charms":      [{ "id": 5, "name": "Amuleto Z", "skills": [[1, 1]] }],
  "decorations": [{ "id": 200, "name": "Gema W", "kind": "armor", "slot": 2, "skills": [[1, 1]] }],
  "monsters":    [{ "id": -1547364608, "name": "Rey Dau", "species": "flying-wyvern",
                   "weaknesses": [{ "element": "ice", "level": 1 }],
                   "parts": [{ "key": "head", "name": "Cabeça",
                               "hitzones": { "slash": 0.6, "blunt": 0.65, "pierce": 0.5, "fire": 0.05, "water": 0.15,
                                             "thunder": 0, "ice": 0.2, "dragon": 0.05 } }] }]
}
```

Os monstros vêm do repositório de dados do mhdb (`LartTyler/mhdb-wilds-data`, arquivos `LargeMonsters.json` e `PartNames.json`), porque o endpoint `/monsters` da API respondia com erro (522) quando o modo dano foi escrito. A atualização automática no navegador baixa esses arquivos junto com os catálogos. Partes repetidas (ex.: vários "Couro") ganham número, e só entram fraquezas elementais sem condição.

O script de dados já aplica as filtragens do modelo: só armaduras de alto rank e, para cada amuleto, só o rank de maior nível. O `kind` das armaduras é um entre `head`, `chest`, `arms`, `waist` e `legs`. O das gemas é `weapon` ou `armor`.

### Formato da resposta

```jsonc
{
  "status": "Optimal",
  "solveMs": 42,
  "weapon": { "id": 101, "name": "...", "kind": "...", "slots": [{ "slotSize": 2, "decoration": { "id": 200, "name": "...", "slot": 2 } }], "skills": [] },
  "armor": [ { "id": 10, "name": "...", "kind": "head", "slots": [], "skills": [{ "name": "...", "level": 2 }] } ],
  "charm": { "id": 5, "name": "...", "skills": [] },
  "skills": [
    {
      "id": 1,
      "name": "Reforço de Ataque",
      "iconKind": "attack",
      "level": 5,
      "rawLevel": 6,
      "maxLevel": 5,
      "overflow": 1,
      "minRequired": null,
      "isTarget": true,
      "priority": 1,
      "status": "target_acquired",   // target_acquired | target_unacquired | extra_acquired
      "sources": [
        { "source": "Cabeça: Peça X", "level": 2, "type": "armor_native" }
      ]
    }
  ]
}
```

Os tipos de origem em `sources` são `weapon_native`, `armor_native`, `charm_native` e `decoration`.

## Hipóteses e limitações

O modelo adota as seguintes hipóteses simplificadoras:

- **Arma fixa.** A arma é escolhida pelo usuário e não faz parte da otimização.
- **Apenas alto rank.** Armaduras de outros ranks são descartadas.
- **Amuleto no rank máximo.** Cada amuleto é considerado apenas em seu rank de maior nível.
- **Estoque ilimitado de gemas.** Não há limite de quantidade por tipo de gema, nem controle de gemas que o jogador já possui.
- **Encaixes de tamanho 1 a 3.** As restrições C3 e C4 cobrem esses três tamanhos.
- **Sem bônus de conjunto ou de grupo.** Apenas as habilidades listadas diretamente em cada item são contabilizadas.
- **Modo dano: valor médio por golpe.** Não simula a luta no tempo: não há combos, fio que cai, vigor, status (veneno, explosão), dano de frasco ou projétil, nem partes que mudam com raiva ou quebra. Condicionais entram pela média do tempo ativo, e o golpe de referência é um único motion value por tipo de arma.
- **Modo dano: só corpo a corpo.** Arco e fuzilarcos ficam de fora.
- **Teto padrão 7.** Habilidades sem nível máximo definido assumem o teto 7, o que também sustenta a garantia lexicográfica dos pesos.

## Extensões possíveis

- Limitar a quantidade de cada gema conforme o inventário do jogador.
- Incluir bônus de conjunto e de grupo como restrições condicionais, usando variáveis binárias de ativação.
- Modo dano: armas à distância, motion values por golpe ou combo, status e dano de frasco.
- Modo dano: confirmar os valores de Elemento Crítico e Olho da Mente.
