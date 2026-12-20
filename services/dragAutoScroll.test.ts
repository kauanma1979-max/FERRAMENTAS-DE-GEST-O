import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAutoScrollVelocity,
  createDragAutoScrollController,
  DEFAULT_AUTOSCROLL_CONFIG,
} from './dragAutoScroll';

const prevWindow = (globalThis as Record<string, unknown>).window;
const prevDocument = (globalThis as Record<string, unknown>).document;

afterEach(() => {
  if (prevWindow === undefined) {
    delete (globalThis as Record<string, unknown>).window;
  } else {
    (globalThis as Record<string, unknown>).window = prevWindow;
  }
  if (prevDocument === undefined) {
    delete (globalThis as Record<string, unknown>).document;
  } else {
    (globalThis as Record<string, unknown>).document = prevDocument;
  }
});

describe('Correção Crítica — Rolagem Automática durante Drag & Drop', () => {
  it('calcula velocidade progressiva para cima, zero no centro e progressiva para baixo', () => {
    const vh = 800;

    // Centro da tela: não rola
    assert.equal(computeAutoScrollVelocity(400, vh), 0);
    assert.equal(computeAutoScrollVelocity(120, vh), 0);
    assert.equal(computeAutoScrollVelocity(vh - 120, vh), 0);

    // Próximo da borda superior: velocidade negativa (sobe) e maior quanto mais perto da borda
    const topMild = computeAutoScrollVelocity(80, vh);
    const topStrong = computeAutoScrollVelocity(5, vh);
    assert.ok(topMild < 0, `Esperado < 0, obtido ${topMild}`);
    assert.ok(topStrong < topMild, `Esperado mais rápido perto da borda: ${topStrong} < ${topMild}`);
    assert.ok(Math.abs(topStrong) <= DEFAULT_AUTOSCROLL_CONFIG.maxSpeedPxPerFrame + 0.01);

    // Próximo da borda inferior: velocidade positiva (desce) e maior quanto mais perto da borda
    const bottomMild = computeAutoScrollVelocity(vh - 80, vh);
    const bottomStrong = computeAutoScrollVelocity(vh - 5, vh);
    assert.ok(bottomMild > 0, `Esperado > 0, obtido ${bottomMild}`);
    assert.ok(bottomStrong > bottomMild, `Esperado mais rápido perto da borda: ${bottomStrong} > ${bottomMild}`);
    assert.ok(bottomStrong <= DEFAULT_AUTOSCROLL_CONFIG.maxSpeedPxPerFrame + 0.01);
  });

  it('rola uma página extensa para baixo e depois para cima em zoom 100% e para ao soltar', () => {
    let scrollY = 0;
    const viewportHeight = 720;
    const scrollHeight = 3200; // Página bem mais alta que a viewport
    let rafQueue: Array<() => void> = [];
    let rafSeq = 1;
    let canceledIds: number[] = [];
    const listeners = new Map<string, Set<EventListener>>();

    const mockWindow = {
      innerHeight: viewportHeight,
      get scrollY() {
        return scrollY;
      },
      scrollTo: ({ top }: { top: number }) => {
        scrollY = Math.max(0, Math.min(scrollHeight - viewportHeight, top));
      },
      requestAnimationFrame: (cb: () => void) => {
        rafQueue.push(cb);
        return rafSeq++;
      },
      cancelAnimationFrame: (id: number) => {
        canceledIds.push(id);
      },
      addEventListener: (type: string, fn: EventListener) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: EventListener) => {
        listeners.get(type)?.delete(fn);
      },
      getComputedStyle: () => ({ overflowY: 'visible' }),
    };

    const mockDocument = {
      documentElement: { scrollHeight },
      body: {},
    };

    (globalThis as Record<string, unknown>).window = mockWindow;
    (globalThis as Record<string, unknown>).document = mockDocument;

    const controller = createDragAutoScrollController({
      edgeThresholdPx: 96,
      maxSpeedPxPerFrame: 22,
      minSpeedPxPerFrame: 4,
    });

    const flushFrames = (count: number) => {
      for (let i = 0; i < count; i++) {
        const batch = [...rafQueue];
        rafQueue = [];
        for (const fn of batch) fn();
      }
    };

    controller.start();
    // Segunda chamada start() não cria loop duplicado
    controller.start();
    assert.equal(controller.isActive(), true);
    assert.equal(rafQueue.length, 1);

    // 1. Arrasta próximo à borda inferior -> rola para baixo
    controller.updatePointer(viewportHeight - 10);
    flushFrames(20);
    assert.ok(scrollY > 250, `Esperado descer > 250px, obteve ${scrollY}`);
    const afterDownScroll = scrollY;

    // 2. Move para o centro -> para de rolar
    controller.updatePointer(viewportHeight / 2);
    flushFrames(10);
    assert.equal(scrollY, afterDownScroll);

    // 3. Arrasta próximo à borda superior -> rola de volta para cima
    controller.updatePointer(10);
    flushFrames(20);
    assert.ok(scrollY < afterDownScroll - 200, `Esperado subir > 200px, obteve ${scrollY}`);

    // 4. Simula evento dragend -> interrompe imediatamente e limpa listeners
    const dragEndHandlers = Array.from(listeners.get('dragend') ?? []);
    assert.ok(dragEndHandlers.length > 0);
    dragEndHandlers[0]({} as Event);

    assert.equal(controller.isActive(), false);
    assert.ok(canceledIds.length >= 1);
    for (const set of listeners.values()) {
      assert.equal(set.size, 0, 'Todos os listeners devem ser removidos ao finalizar o arraste');
    }

    const finalScrollY = scrollY;
    flushFrames(5);
    assert.equal(scrollY, finalScrollY, 'Não deve continuar rolando após encerrar o arraste');
  });
});
