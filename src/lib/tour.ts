// Tutorial guiado (driver.js): percorre as partes da página montando uma build de exemplo.
// Carregado sob demanda, para não pesar na abertura do app.
import { driver, type DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';
import { tick } from 'svelte';
import '../styles/tour.css';
import { S, SPECIAL_SKILL } from './profiles.ts';

/** Build de exemplo: Espadão de fogo que já traz Reforço Crítico +3. */
export const EXAMPLE = {
  weaponKind: 'great-sword',
  weaponId: 265, // Espadafogo de Rathalos
  skills: [S.attackBoost, S.criticalEye, SPECIAL_SKILL.fire],
};

/** Parte da tela que um passo precisa visível (aba e seção do accordion). */
export type TourView = 'weapon' | 'charm' | 'skills' | 'build';

/** O que o tutorial pode fazer no app. */
export interface TourHost {
  /** Havia uma build na tela antes do tutorial (ela volta no fim). */
  hadBuild: boolean;
  show(view: TourView): void;
  setWeaponKind(kind: string): void;
  setWeapon(id: number): void;
  setSkills(ids: number[]): void;
  onEnd(): void;
}

type TourStep = DriveStep & { prepare?: () => void };

const at = (name: string) => `[data-tour="${name}"]`;

/** Espera o elemento existir e ter tamanho (aba trocada, accordion aberto, build calculada). */
function waitFor(selector: string, timeout: number): Promise<void> {
  const ready = () => (document.querySelector(selector)?.getClientRects().length ?? 0) > 0;
  return new Promise((resolve) => {
    const start = performance.now();
    const check = () => {
      if (ready() || performance.now() - start > timeout) resolve();
      else requestAnimationFrame(check);
    };
    check();
  });
}

export function runTour(host: TourHost) {
  const steps: TourStep[] = [
    {
      popover: {
        title: 'Bem-vindo, caçador!',
        description:
          'Este otimizador procura a combinação de armadura, amuleto e gemas que ativa as habilidades que você quer. ' +
          'Em menos de um minuto vamos montar uma build de exemplo e conhecer cada parte da página.',
      },
    },
    {
      element: at('weapon'),
      prepare: () => host.show('weapon'),
      popover: {
        title: '1 · Arma',
        description:
          'Tudo começa pela arma. Ela define o ataque, os encaixes de gema e algumas habilidades que já vêm de fábrica.',
      },
    },
    {
      element: at('weapon-kinds'),
      prepare: () => {
        host.show('weapon');
        host.setWeaponKind(EXAMPLE.weaponKind);
      },
      popover: {
        title: 'Tipo de arma',
        description: 'Escolha um dos 14 tipos. No exemplo vamos de <strong>Espadão</strong>.',
      },
    },
    {
      element: at('weapon-filters'),
      prepare: () => host.show('weapon'),
      popover: {
        title: 'Filtros',
        description:
          'Estreite a lista por <strong>raridade</strong>, <strong>elemento</strong> ou <strong>encaixes</strong> mínimos. ' +
          'Passe o mouse nos ícones para ver o nome de cada um.',
      },
    },
    {
      element: at('weapon-search'),
      prepare: () => {
        host.show('weapon');
        host.setWeaponKind(EXAMPLE.weaponKind);
        host.setWeapon(EXAMPLE.weaponId);
      },
      popover: {
        title: 'Busca da arma',
        description:
          'Digite o nome, o elemento ou uma habilidade da arma. Escolhemos a <strong>Espadafogo de Rathalos</strong>, ' +
          'um Espadão de fogo.',
      },
    },
    {
      element: at('weapon-card'),
      prepare: () => {
        host.show('weapon');
        host.setWeapon(EXAMPLE.weaponId);
      },
      popover: {
        title: 'Ficha da arma',
        description:
          'Ataque, afinidade, elemento, encaixes, afiação e as habilidades da própria arma. ' +
          'Clique na imagem para ampliá-la.',
      },
    },
    {
      element: at('charm'),
      prepare: () => host.show('charm'),
      popover: {
        title: '2 · Amuleto (opcional)',
        description:
          'Se você já tem um amuleto, fixe-o aqui. Deixando vazio, o otimizador escolhe o melhor por você — ' +
          'é o que faremos no exemplo.',
      },
    },
    {
      element: at('skill-search'),
      prepare: () => host.show('skills'),
      popover: {
        title: '3 · Habilidades desejadas',
        description:
          'Busque habilidades pelo nome ou pelo efeito. As categorias acima da busca filtram o que aparece na lista.',
      },
    },
    {
      element: at('skill-granted'),
      prepare: () => host.show('skills'),
      popover: {
        title: 'Já garantidas',
        description:
          'Pontos que a arma (e o amuleto fixo) já dão. A Espadafogo traz <strong>Reforço Crítico +3</strong> de graça.',
      },
    },
    {
      element: at('skill-presets'),
      prepare: () => host.show('skills'),
      popover: {
        title: 'Perfis prontos',
        description:
          'Atalhos que adicionam um conjunto de habilidades de uma vez. O perfil <strong>Sugerido</strong> se adapta à arma escolhida.',
      },
    },
    {
      element: at('priority-list'),
      prepare: () => {
        host.show('skills');
        host.setSkills(EXAMPLE.skills);
      },
      popover: {
        title: 'Lista de prioridade',
        description:
          'Adicionamos <strong>Reforço de Ataque</strong>, <strong>Olho Crítico</strong> e <strong>Ataque de Fogo</strong>. ' +
          'A ordem importa: a primeira é a mais importante. Arraste pela alça para reordenar e use <strong>− N +</strong> ' +
          'para exigir um nível mínimo.',
      },
    },
    {
      element: at('result-head'),
      prepare: () => host.show('build'),
      popover: {
        title: 'Sua build',
        description:
          'A build é recalculada sozinha a cada mudança, direto no seu navegador. Aqui está o resumo: quantas habilidades ' +
          'foram ativadas, quantas chegaram ao máximo e os encaixes que sobraram. ' +
          '<strong>Texto</strong> e <strong>Link</strong> copiam a build para compartilhar.',
      },
    },
    {
      element: at('result-equip'),
      prepare: () => host.show('build'),
      popover: {
        title: 'Equipamentos e gemas',
        description:
          'Cada peça com as gemas sugeridas (passe o mouse para ver detalhes). Use o <strong>cadeado</strong> para travar ' +
          'uma peça e otimizar o resto, ou o <strong>proibido</strong> se você não tem a peça.',
      },
    },
    {
      element: at('result-skills'),
      prepare: () => host.show('build'),
      popover: {
        title: 'Habilidades obtidas',
        description:
          'O nível alcançado de cada habilidade desejada e de onde vieram os pontos: arma, armadura, amuleto ou gema. ' +
          'Quando nem tudo cabe, as últimas da lista de prioridade ficam de fora e aparecem em vermelho. ' +
          'Habilidades que entraram de brinde ficam em “Habilidades extras”.',
      },
    },
    {
      element: at('help'),
      popover: {
        title: 'Pronto!',
        description:
          'Agora é com você. Para rever este tutorial, é só clicar aqui. ' +
          (host.hadBuild
            ? 'Ao fechar, a sua build anterior volta para a tela.'
            : 'O exemplo fica na tela para você experimentar.'),
      },
    },
  ];

  let moving = false;

  /** Deixa a tela pronta para o passo e só então o mostra (a build pode levar um instante). */
  async function go(index: number) {
    if (moving || index < 0) return;
    if (index >= steps.length) {
      tour.destroy();
      return;
    }
    moving = true;
    const step = steps[index];
    const waitingForBuild = String(step.element ?? '').includes('result');
    if (waitingForBuild) tour.updatePopover({ nextBtnText: 'Calculando…', disableButtons: ['next', 'previous'] });
    try {
      step.prepare?.();
      await tick();
      if (typeof step.element === 'string') await waitFor(step.element, waitingForBuild ? 15_000 : 2_000);
    } finally {
      moving = false;
    }
    if (tour.isActive()) tour.moveTo(index);
  }

  const tour = driver({
    steps,
    showProgress: true,
    progressText: '{{current}} de {{total}}',
    nextBtnText: 'Próximo',
    prevBtnText: 'Voltar',
    doneBtnText: 'Concluir',
    closeBtnLabel: 'Fechar tutorial',
    popoverClass: 'mh-tour',
    overlayColor: '#000',
    overlayOpacity: 0.72,
    stagePadding: 6,
    stageRadius: 8,
    smoothScroll: true,
    overlayClickBehavior: 'none',
    // Preparar um passo pode esconder o elemento do passo atual (accordion, aba): quem avança é o `go`
    onElementMissing: 'stay',
    onNextClick: () => void go((tour.getActiveIndex() ?? -1) + 1),
    onPrevClick: () => void go((tour.getActiveIndex() ?? 1) - 1),
    onDoneClick: () => tour.destroy(),
    onDestroyed: () => host.onEnd(),
  });

  tour.drive(0);
}
