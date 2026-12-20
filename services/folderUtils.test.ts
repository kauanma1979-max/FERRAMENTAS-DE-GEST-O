import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ManagementTool } from '../types';
import {
  ALL_TOOLS_VIEW,
  deleteFolderFromTools,
  filterToolsByView,
  findDuplicateToolIds,
  getDerivedFolders,
  getFolderGroups,
  moveToolToFolder,
  renameFolderInTools,
  reorderFoldersByName,
  reorderToolsById,
  UNCATEGORIZED_VIEW,
  validateFolderName,
} from './folderUtils';
import {
  buildBackupPayload,
  computeCanonicalToolsSha256,
  parseBackupJsonContent,
  safeMergeTools,
  sanitizeToolsForBackup,
} from './driveSync';

const BASE_TOOLS: ManagementTool[] = [
  { id: 't1', name: 'Notion', url: 'https://notion.so', icon: 'fa-brands fa-notion', color: '#000000' },
  { id: 't2', name: 'Trello', url: 'https://trello.com', icon: 'fa-brands fa-trello', color: '#0079bf' },
  { id: 't3', name: 'Slack', url: 'https://slack.com', icon: 'fa-brands fa-slack', color: '#7e22ce' },
];

describe('Organização por Pastas e Drag & Drop por ID', () => {
  it('1. valida nome de pasta (vazio, reservado e duplicidade case-insensitive)', () => {
    assert.equal(validateFolderName('   ', ['Financeiro']).valid, false);
    assert.equal(validateFolderName('Todas as ferramentas', []).valid, false);
    assert.equal(validateFolderName('sem categoria', []).valid, false);
    assert.equal(validateFolderName('financeiro', ['Financeiro']).valid, false);
    assert.equal(validateFolderName('  Projetos  ', ['Financeiro']).normalized, 'Projetos');
    // Permite alterar apenas maiúsculas/minúsculas ao renomear a própria pasta
    assert.equal(
      validateFolderName('FINANCEIRO', ['Financeiro'], 'Financeiro').valid,
      true
    );
  });

  it('2. classifica cartão em uma pasta e exibe somente nela sem duplicar (Teste 1)', () => {
    const res = moveToolToFolder(BASE_TOOLS, 't1', 'Administração');
    assert.equal(res.changed, true);
    assert.equal(res.tools.length, 3);
    assert.equal(findDuplicateToolIds(res.tools).length, 0);

    const adminTools = filterToolsByView(res.tools, 'Administração');
    assert.deepEqual(adminTools.map((t) => t.id), ['t1']);

    const uncatTools = filterToolsByView(res.tools, UNCATEGORIZED_VIEW);
    assert.deepEqual(uncatTools.map((t) => t.id), ['t2', 't3']);

    // Dados originais preservados
    assert.equal(adminTools[0].url, 'https://notion.so');
    assert.equal(adminTools[0].color, '#000000');
    assert.equal(adminTools[0].icon, 'fa-brands fa-notion');
  });

  it('3. move cartão entre pastas preservando ID original sem duplicação (Teste 2)', () => {
    const step1 = moveToolToFolder(BASE_TOOLS, 't2', 'Projetos').tools;
    const step2 = moveToolToFolder(step1, 't2', 'Qualidade');
    assert.equal(step2.changed, true);
    assert.equal(step2.tools.length, 3);
    assert.equal(findDuplicateToolIds(step2.tools).length, 0);
    assert.equal(filterToolsByView(step2.tools, 'Projetos').length, 0);
    assert.deepEqual(filterToolsByView(step2.tools, 'Qualidade').map((t) => t.id), ['t2']);
  });

  it('4. reordena cartões dentro da mesma pasta usando IDs permanentes (Teste 3)', () => {
    let tools = moveToolToFolder(BASE_TOOLS, 't1', 'Sistemas').tools;
    tools = moveToolToFolder(tools, 't3', 'Sistemas').tools;

    // Ordem inicial em Sistemas: t1, t3 (t2 em Sem categoria no meio)
    const reordered = reorderToolsById(tools, 't3', 't1');
    assert.equal(reordered.changed, true);
    assert.deepEqual(filterToolsByView(reordered.tools, 'Sistemas').map((t) => t.id), ['t3', 't1']);
    assert.equal(reordered.tools.length, 3);
    assert.equal(reordered.tools.find((t) => t.id === 't2')?.category, undefined);

    // Reordenação cruzada na visão Todas as ferramentas sincroniza categoria do destino
    const cross = reorderToolsById(reordered.tools, 't2', 't1', { syncCategoryWithTarget: true });
    assert.equal(cross.changed, true);
    assert.equal(cross.movedCategory, 'Sistemas');
    assert.equal(cross.tools.find((t) => t.id === 't2')?.category, 'Sistemas');
  });

  it('5. remove cartão de pasta movendo para Sem categoria sem apagar registro (Teste 4)', () => {
    const withCat = moveToolToFolder(BASE_TOOLS, 't1', 'Indicadores').tools;
    const removed = moveToolToFolder(withCat, 't1', UNCATEGORIZED_VIEW);
    assert.equal(removed.changed, true);
    assert.equal(removed.tools.length, 3);
    const tool = removed.tools.find((t) => t.id === 't1')!;
    assert.equal('category' in tool, false);
    assert.equal(tool.url, 'https://notion.so');
  });

  it('6. renomeia pasta atualizando todos os cartões associados (Teste 5)', () => {
    let tools = moveToolToFolder(BASE_TOOLS, 't1', 'Financeiro').tools;
    tools = moveToolToFolder(tools, 't2', 'financeiro').tools;

    const renamed = renameFolderInTools(tools, 'Financeiro', 'Gestão Financeira');
    assert.equal(renamed.updatedCount, 2);
    assert.equal(filterToolsByView(renamed.tools, 'Financeiro').length, 0);
    assert.deepEqual(
      filterToolsByView(renamed.tools, 'Gestão Financeira').map((t) => t.id),
      ['t1', 't2']
    );
    assert.equal(renamed.tools.find((t) => t.id === 't3')?.category, undefined);
  });

  it('7. exclui pasta preservando todos os cartões, URLs, ícones e imagens em Sem categoria (Teste 6)', () => {
    const withImage: ManagementTool[] = [
      { ...BASE_TOOLS[0], category: 'Legislação', image: 'data:image/png;base64,ABC' },
      { ...BASE_TOOLS[1], category: 'Legislação' },
      BASE_TOOLS[2],
    ];

    const deleted = deleteFolderFromTools(withImage, 'Legislação');
    assert.equal(deleted.reclassifiedCount, 2);
    assert.equal(deleted.tools.length, 3);
    assert.equal(deleted.tools[0].category, undefined);
    assert.equal(deleted.tools[0].image, 'data:image/png;base64,ABC');
    assert.equal(deleted.tools[0].url, 'https://notion.so');
    assert.equal(filterToolsByView(deleted.tools, UNCATEGORIZED_VIEW).length, 3);
  });

  it('8. deriva pastas em ordem de primeira aparição e inclui pastas vazias na sessão', () => {
    const tools = moveToolToFolder(BASE_TOOLS, 't1', 'Projetos').tools;
    const derived = getDerivedFolders(tools, ['Logística', 'projetos']);
    assert.equal(derived.totalCount, 3);
    assert.equal(derived.uncategorizedCount, 2);
    assert.deepEqual(
      derived.folders.map((f) => ({ name: f.name, count: f.count, empty: f.isEmptySessionOnly })),
      [
        { name: 'Projetos', count: 1, empty: false },
        { name: 'Logística', count: 0, empty: true },
      ]
    );

    const groups = getFolderGroups(tools, ['Logística']);
    assert.deepEqual(groups.map((g) => g.label), ['Projetos', 'Logística', 'Sem categoria']);
    assert.deepEqual(filterToolsByView(tools, ALL_TOOLS_VIEW).length, 3);
  });

  it('8b. reordena categorias preservando IDs, propriedades e ordem interna dos links', () => {
    const categorized: ManagementTool[] = [
      { id: 'a1', name: 'A1', url: 'https://a1.com', icon: 'fa-solid fa-link', color: '#000', category: 'Administração' },
      { id: 'f1', name: 'F1', url: 'https://f1.com', icon: 'fa-solid fa-link', color: '#111', category: 'Financeiro' },
      { id: 'a2', name: 'A2', url: 'https://a2.com', icon: 'fa-solid fa-link', color: '#222', category: 'Administração' },
      { id: 'p1', name: 'P1', url: 'https://p1.com', icon: 'fa-solid fa-link', color: '#333', category: 'Projetos' },
      { id: 'u1', name: 'U1', url: 'https://u1.com', icon: 'fa-solid fa-link', color: '#444' },
    ];

    const reordered = reorderFoldersByName(categorized, 'Projetos', 'Administração');
    assert.equal(reordered.changed, true);
    assert.equal(findDuplicateToolIds(reordered.tools).length, 0);
    assert.equal(reordered.tools.length, 5);

    const derived = getDerivedFolders(reordered.tools);
    assert.deepEqual(
      derived.folders.map((f) => f.name),
      ['Projetos', 'Administração', 'Financeiro']
    );
    // Ordem interna preservada dentro de Administração (a1 antes de a2)
    assert.deepEqual(
      filterToolsByView(reordered.tools, 'Administração').map((t) => t.id),
      ['a1', 'a2']
    );
    // Sem categoria permanece intacto no final
    assert.deepEqual(
      filterToolsByView(reordered.tools, UNCATEGORIZED_VIEW).map((t) => t.id),
      ['u1']
    );
  });

  it('9. preserva category na exportação/importação JSON e aceita backup legado sem category (Testes 7, 8 e 9)', async () => {
    // Exportação / persistência JSON mantendo categorias e ordem
    const organized: ManagementTool[] = [
      { ...BASE_TOOLS[1], category: 'Projetos' },
      { ...BASE_TOOLS[0], category: 'Administração' },
      BASE_TOOLS[2],
    ];
    const exportedJson = JSON.stringify(organized, null, 2);
    const reimported = await parseBackupJsonContent(exportedJson);
    assert.deepEqual(
      reimported.tools.map((t) => ({ id: t.id, category: t.category })),
      [
        { id: 't2', category: 'Projetos' },
        { id: 't1', category: 'Administração' },
        { id: 't3', category: undefined },
      ]
    );

    // Importação de backup antigo (array sem propriedade category)
    const legacyJson = JSON.stringify(BASE_TOOLS);
    const legacyParsed = await parseBackupJsonContent(legacyJson);
    assert.equal(legacyParsed.format, 'tools_array');
    assert.equal(legacyParsed.tools.length, 3);
    assert.equal(filterToolsByView(legacyParsed.tools, UNCATEGORIZED_VIEW).length, 3);
    assert.equal(findDuplicateToolIds(legacyParsed.tools).length, 0);
  });

  it('10. preserva category no backup versionado Google Drive e detecta conflito se categoria divergir (Testes 10 e 12)', async () => {
    const localTools: ManagementTool[] = [
      { ...BASE_TOOLS[0], category: 'Qualidade' },
      BASE_TOOLS[1],
    ];
    const built = await buildBackupPayload({
      tools: localTools,
      installationId: 'inst-folder-test',
      revision: 4,
    });
    const reparsed = await parseBackupJsonContent(built.jsonText);
    assert.equal(reparsed.tools[0].category, 'Qualidade');
    assert.equal(reparsed.tools[1].category, undefined);

    // Mudança de categoria deve alterar o hash SHA-256 canônico (acionando autosave/sync)
    const hashBefore = await computeCanonicalToolsSha256(BASE_TOOLS.slice(0, 2));
    const hashAfter = await computeCanonicalToolsSha256(localTools);
    assert.notEqual(hashBefore, hashAfter);

    // Espaço em branco em category normaliza de forma determinística
    const padded = sanitizeToolsForBackup([{ ...BASE_TOOLS[0], category: '  Qualidade  ' }]);
    assert.equal(padded[0].category, 'Qualidade');
    const blank = sanitizeToolsForBackup([{ ...BASE_TOOLS[0], category: '   ' }]);
    assert.equal('category' in blank[0], false);

    // Conflito quando mesmo ID recebe categorias diferentes em dois dispositivos
    const remoteConflict: ManagementTool[] = [
      { ...BASE_TOOLS[0], category: 'Planejamento' },
      BASE_TOOLS[1],
    ];
    const mergeAssessment = safeMergeTools(localTools, remoteConflict);
    assert.equal(mergeAssessment.isSafe, false);
    assert.deepEqual(mergeAssessment.conflictingToolIds, ['t1']);
  });
});
