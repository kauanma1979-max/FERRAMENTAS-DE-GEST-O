export interface AutoScrollConfig {
  /** Distância (px) das extremidades superior/inferior que ativa a rolagem automática */
  edgeThresholdPx: number;
  /** Velocidade máxima (px por frame ~16ms) próxima à borda */
  maxSpeedPxPerFrame: number;
  /** Velocidade mínima (px por frame) ao entrar na zona de ativação */
  minSpeedPxPerFrame: number;
}

export const DEFAULT_AUTOSCROLL_CONFIG: AutoScrollConfig = {
  edgeThresholdPx: 96,
  maxSpeedPxPerFrame: 22,
  minSpeedPxPerFrame: 4,
};

/**
 * Calcula a velocidade vertical de rolagem com base na posição Y do ponteiro na janela.
 * Retorna valor negativo para subir, positivo para descer e 0 fora da zona de ativação.
 */
export const computeAutoScrollVelocity = (
  pointerY: number,
  viewportHeight: number,
  config: AutoScrollConfig = DEFAULT_AUTOSCROLL_CONFIG
): number => {
  if (
    !Number.isFinite(pointerY) ||
    !Number.isFinite(viewportHeight) ||
    viewportHeight <= 0
  ) {
    return 0;
  }

  const threshold = Math.max(24, Math.min(config.edgeThresholdPx, viewportHeight / 3));
  const speedRange = Math.max(0, config.maxSpeedPxPerFrame - config.minSpeedPxPerFrame);

  if (pointerY < threshold) {
    const distanceFromTop = Math.max(0, pointerY);
    const ratio = Math.min(1, Math.max(0, (threshold - distanceFromTop) / threshold));
    // Curva quadrática suave para evitar saltos bruscos
    return -(config.minSpeedPxPerFrame + speedRange * ratio * ratio);
  }

  const bottomStart = viewportHeight - threshold;
  if (pointerY > bottomStart) {
    const distanceFromBottom = Math.max(0, viewportHeight - pointerY);
    const ratio = Math.min(1, Math.max(0, (threshold - distanceFromBottom) / threshold));
    return config.minSpeedPxPerFrame + speedRange * ratio * ratio;
  }

  return 0;
};

export interface DragAutoScrollController {
  start: () => void;
  updatePointer: (clientY: number) => void;
  stop: () => void;
  isActive: () => boolean;
}

/**
 * Encontra o container interno rolável (se existir) ou retorna null para rolar window.
 */
const findScrollableContainer = (el: HTMLElement | null): HTMLElement | null => {
  if (typeof window === 'undefined' || !el) return null;
  let current: HTMLElement | null = el;
  while (current && current !== document.body && current !== document.documentElement) {
    const style = window.getComputedStyle(current);
    const canScrollY =
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      current.scrollHeight > current.clientHeight + 2;
    if (canScrollY) return current;
    current = current.parentElement;
  }
  return null;
};

/**
 * Controlador único de autoscroll durante operações de arraste.
 * Usa requestAnimationFrame sem múltiplos loops simultâneos e limpa listeners em
 * drop, dragend, pointerup, pointercancel, blur e stop().
 */
export const createDragAutoScrollController = (
  config: AutoScrollConfig = DEFAULT_AUTOSCROLL_CONFIG
): DragAutoScrollController => {
  let active = false;
  let rafId: number | null = null;
  let lastPointerY: number | null = null;
  let scrollContainer: HTMLElement | null = null;

  const tick = () => {
    if (!active) {
      rafId = null;
      return;
    }

    if (typeof window !== 'undefined' && lastPointerY !== null) {
      const velocity = computeAutoScrollVelocity(
        lastPointerY,
        window.innerHeight,
        config
      );

      if (velocity !== 0) {
        const prevWindowY = window.scrollY;
        const maxWindowY = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight
        );
        const nextWindowY = Math.max(0, Math.min(maxWindowY, prevWindowY + velocity));

        if (nextWindowY !== prevWindowY) {
          window.scrollTo({ top: nextWindowY, behavior: 'auto' });
        } else if (scrollContainer) {
          const prevInnerY = scrollContainer.scrollTop;
          const maxInnerY = Math.max(
            0,
            scrollContainer.scrollHeight - scrollContainer.clientHeight
          );
          scrollContainer.scrollTop = Math.max(
            0,
            Math.min(maxInnerY, prevInnerY + velocity)
          );
        }
      }
    }

    rafId = window.requestAnimationFrame(tick);
  };

  const handleDragOver = (event: DragEvent) => {
    if (!active) return;
    if (Number.isFinite(event.clientY)) {
      lastPointerY = event.clientY;
      scrollContainer = findScrollableContainer(event.target as HTMLElement | null);
    }
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (!active) return;
    if (Number.isFinite(event.clientY)) {
      lastPointerY = event.clientY;
    }
  };

  const stop = () => {
    if (!active && rafId === null) return;
    active = false;
    lastPointerY = null;
    scrollContainer = null;

    if (rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }

    if (typeof window !== 'undefined') {
      window.removeEventListener('dragover', handleDragOver, true);
      window.removeEventListener('pointermove', handlePointerMove, true);
      window.removeEventListener('dragend', stop, true);
      window.removeEventListener('drop', stop, true);
      window.removeEventListener('pointerup', stop, true);
      window.removeEventListener('pointercancel', stop, true);
      window.removeEventListener('blur', stop);
    }
  };

  const start = () => {
    if (typeof window === 'undefined') return;
    if (active) return;
    active = true;

    // Listeners passivos/sem preventDefault global para não bloquear o scroll normal
    window.addEventListener('dragover', handleDragOver, { capture: true, passive: true });
    window.addEventListener('pointermove', handlePointerMove, { capture: true, passive: true });
    window.addEventListener('dragend', stop, { capture: true, passive: true });
    window.addEventListener('drop', stop, { capture: true, passive: true });
    window.addEventListener('pointerup', stop, { capture: true, passive: true });
    window.addEventListener('pointercancel', stop, { capture: true, passive: true });
    window.addEventListener('blur', stop);

    if (rafId === null) {
      rafId = window.requestAnimationFrame(tick);
    }
  };

  const updatePointer = (clientY: number) => {
    if (!active || !Number.isFinite(clientY)) return;
    lastPointerY = clientY;
  };

  return {
    start,
    updatePointer,
    stop,
    isActive: () => active,
  };
};
