import { beforeEach, expect, it, vi } from 'vitest';
import { runTool, openAiTools } from '@/services/mcp-tools';

const { ws, docs, settings, patch } = vi.hoisted(() => ({
  ws: { root: '/book', listFiles: vi.fn() },
  docs: { docs: [], open: vi.fn(), get: vi.fn() },
  settings: { s: { readOnlyTools:false }, activeAgents: [{ id: 'editor' }], binding: vi.fn() },
  patch: vi.fn(),
}));
vi.mock('@/boot/host', () => ({ host: {} }));
vi.mock('@/stores/workspace', () => ({ useWorkspaceStore: () => ws }));
vi.mock('@/stores/documents', () => ({ useDocumentsStore: () => docs }));
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => settings }));
vi.mock('@/stores/annotations', () => ({ useAnnotationsStore: () => ({ patch }) }));

beforeEach(() => {
  vi.resetAllMocks();
  settings.s.readOnlyTools = false;
  settings.binding.mockReturnValue({ allowed: ['editor'] });
  ws.listFiles.mockResolvedValue(['/book/chapter.md']);
});

it('opens a document listed by the workspace', async () => {
  const path = '/book/chapter.md';
  docs.open.mockResolvedValue({ id: path, name: 'chapter.md' });
  await expect(runTool('open_document', { path }, 'editor')).resolves.toMatchObject({ id: path });
});

it('does not open unlisted documents', async () => {
  await expect(runTool('open_document', { path: '/book/draft.md' }, 'editor')).rejects.toThrow();
  expect(docs.open).not.toHaveBeenCalled();
});

it('respects project disconnection during listing', async () => {
  settings.binding.mockReturnValueOnce({ allowed: ['editor'] }).mockReturnValue({ allowed: [] });
  await expect(runTool('open_document', { path: '/book/chapter.md' }, 'editor')).rejects.toThrow('not connected');
  expect(docs.open).not.toHaveBeenCalled();
});

it('only resolves annotations on visible documents', async () => {
  await expect(runTool('resolve_annotation', { annotationId: 'closed' }, 'editor')).rejects.toThrow('not found');
  expect(patch).not.toHaveBeenCalled();
});

it('advertises read tools and blocks direct and relayed write requests during review',async () => {
  settings.s.readOnlyTools = true;
  const available = openAiTools().map(t => t.function.name);
  expect(available).toContain('get_document');
  for (const name of ['apply_edit','replace_document','resolve_annotation','open_document']) {
    expect(available).not.toContain(name);
    await expect(runTool(name,{},'editor')).rejects.toThrow('read-only');
  }
  expect(docs.open).not.toHaveBeenCalled();
  expect(patch).not.toHaveBeenCalled();
});

it('queues editor changes for individual approval without applying or resolving them',async()=>{
  const {proposals}=await import('@/services/agents/assistance');
  Object.assign(settings.s,{previewEdits:true});
  const doc={id:'/book/p.md',path:'/book/p.md',name:'p.md',content:'one two'};
  docs.get.mockReturnValue(doc);
  try {
    await runTool('apply_edit',{id:doc.id,find:'one',replace:'three'},'editor');
    await runTool('replace_document',{id:doc.id,content:'four'},'editor');
    expect(proposals.value.map(p=>p.replacement)).toEqual(['three','four']);
    expect(doc.content).toBe('one two');
    await expect(runTool('resolve_annotation',{annotationId:'a'},'editor')).rejects.toThrow('reviewer');
    expect(patch).not.toHaveBeenCalled();
  } finally {proposals.value=[];Object.assign(settings.s,{previewEdits:false});}
});
