import { it, expect } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { copyProject } from '../src-electron/services/projectCopies';
it('preserves hidden metadata and binary assets, restores separately and rejects nested destinations', async () => {
  const base = await mkdtemp(join(tmpdir(), 'melani-copy-'));
  try {
    const root = join(base, 'book'),
      folder = join(base, 'copies');
    await mkdir(join(root, 'assets'), { recursive: true });
    await mkdir(folder);
    await writeFile(join(root, '.settings'), 'old');
    await writeFile(join(root, 'assets', 'a.bin'), new Uint8Array([0, 255]));
    await expect(copyProject({ root, folder: join(root, 'assets'), restore: false })).rejects.toThrow('outside');
    const result = await copyProject({ root, folder, restore: false });
    await writeFile(join(root, '.settings'), 'new');
    const restored = await copyProject({ root: result.path, folder: base, restore: true });
    expect(await readFile(join(restored.path, '.settings'), 'utf8')).toBe('old');
    expect([...(await readFile(join(restored.path, 'assets', 'a.bin')))]).toEqual([0, 255]);
    expect(await readFile(join(root, '.settings'), 'utf8')).toBe('new');
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

it('limits retention to matching snapshots and restores selected paths independently', async()=>{
  const base=await mkdtemp(join(tmpdir(),'melani-retention-'));
  try{
    const root=join(base,'drafts'),folder=join(base,'copies'),other=join(base,'other');
    await Promise.all([mkdir(root),mkdir(folder),mkdir(other)]);
    await writeFile(join(root,'first.md'),'original');
    await writeFile(join(root,'second.md'),'private');
    const trashed:string[]=[];
    const make=()=>copyProject({root,folder,restore:false,incremental:true,retain:3},async path=>{trashed.push(path);});
    const first=await make();
    await copyProject({root:other,folder,restore:false});
    await make();await make();const last=await make();
    expect(trashed).toEqual([first.path]);
    await writeFile(join(first.path,'project','first.md'),'changed');
    const restored=await copyProject({root:last.path,folder:base,restore:true,selection:['first.md']});
    expect(await readFile(join(restored.path,'first.md'),'utf8')).toBe('original');
    await expect(readFile(join(restored.path,'second.md'))).rejects.toThrow();
    await expect(copyProject({root:last.path,folder:base,restore:true,selection:['..']})).rejects.toThrow();
  }finally{await rm(base,{recursive:true,force:true});}
});
