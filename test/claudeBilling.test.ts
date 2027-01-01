import {expect,it,vi} from 'vitest';
import {ClaudeCodeProvider} from '../src/services/agents/claude-code';
import {newProfile,type ChatEvent} from '../src/services/agents/types';

const {call,create,credential}=vi.hoisted(()=>({call:vi.fn(),create:vi.fn(),credential:vi.fn()}));
vi.mock('quasar',()=>({Dialog:{create}}));
vi.mock('../src/boot/host',()=>({host:{call}}));
vi.mock('../src/services/locale',()=>({tr:(key:string)=>key}));
vi.mock('../src/services/mcp-tools',()=>({mcpCredential:credential,revokeMcpCredential:vi.fn()}));

it('cancelling a Claude key override warning prevents starting the assistant or sharing content',async()=>{
  call.mockResolvedValue(true);
  create.mockReturnValue({onOk:()=>({onDismiss:(cancel:()=>void)=>cancel()})});
  const p=newProfile('claude'),events:ChatEvent[]=[];
  await new ClaudeCodeProvider(()=>p).send('Private text',{systemPrompt:'',history:[],cwd:null},e=>events.push(e));
  expect(call.mock.calls).toEqual([['claude:keyOverride']]);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({message:expect.stringContaining('bill the API')}));
  expect(credential).not.toHaveBeenCalled();
  expect(events).toEqual([{type:'error',message:'Cancelled before sending.'}]);
});
