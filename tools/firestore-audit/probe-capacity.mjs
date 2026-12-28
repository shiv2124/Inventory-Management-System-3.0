// Isolated emulator experiment. Never deploys rules or contacts production.
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const jar=process.env.FIRESTORE_EMULATOR_JAR;
if(!jar)throw new Error('Set FIRESTORE_EMULATOR_JAR to the local emulator jar.');
const port=Number(process.env.CAPACITY_PORT||8287);
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid local port');
const host='127.0.0.1:'+port, suffix=randomUUID();
const schema='src/services/.capacity-schema-'+suffix+'.js';
const gateway='src/services/.capacity-gateway-'+suffix+'.js';
const rules='.capacity-'+suffix+'.rules';
const fixture='tests/.capacity-'+suffix+'.mjs';
const files=[schema,gateway,rules,fixture];
const read=p=>readFile(join(root,p),'utf8');
let emulator;
try{
  const original=await read('firestore.rules');
  const expanded=process.argv.includes('--expanded');
  const proofArg=process.argv.find(arg=>arg.startsWith('--proof-lines='));
  const proofLines=proofArg?Number(proofArg.split('=')[1]):100;
  if(!Number.isInteger(proofLines)||proofLines<1||proofLines>100)throw new Error('Invalid proof line count');
  let rulesText=original;
  if(expanded){
    const checks=Array.from({length:proofLines},(_,i)=>`saleLineAt(request.resource.data,${i})`).join(' && ');
    const totals=Array.from({length:proofLines},(_,i)=>`saleAmountAt(request.resource.data,${i})`).join('+');
    const pattern=/&& saleLineAt\(request.resource.data,0\)[\s\S]*?&& request.resource.data.totalPaise == saleAmountAt\(request.resource.data,0\)[\s\S]*?saleAmountAt\(request.resource.data,7\)/;
    if(!pattern.test(rulesText))throw new Error('Sale proof pattern changed');
    rulesText=rulesText.replace('request.resource.data.productIds.size() <= 8','request.resource.data.productIds.size() <= '+proofLines)
      .replace(pattern,`&& ${checks}\n        && request.resource.data.totalPaise == ${totals}`);
  }
  const schemaText=(await read('src/services/sparkSchema.js')).replace('DIRECT_RULES_LINE_BUDGET=8','DIRECT_RULES_LINE_BUDGET=100');
  const gatewayText=(await read('src/services/sparkGateway.js')).replace("'./sparkSchema.js'","'./.capacity-schema-"+suffix+".js'");
  const base=await read('tests/spark.test.mjs');
  const cut=base.indexOf("test('held bill");
  if(cut<0)throw new Error('Integration fixture changed');
  const prefix=base.slice(0,cut).replace("'../src/services/sparkGateway.js'","'../src/services/.capacity-gateway-"+suffix+".js'")
    .replace("readFile('firestore.rules'","readFile(process.env.CAPACITY_RULES_FILE");
  const cases=await read('tools/firestore-audit/capacity-cases.mjs');
  await Promise.all([[schema,schemaText],[gateway,gatewayText],[rules,rulesText],[fixture,prefix+'\n'+cases]].map(([p,s])=>writeFile(join(root,p),s)));
  // Refuse an occupied port, so an existing emulator is never cleared.
  const {createServer}=await import('node:net');
  const server=createServer();
  await new Promise((resolve,reject)=>server.once('error',reject).listen(port,'127.0.0.1',resolve));
  await new Promise(resolve=>server.close(resolve));
  const log=createWriteStream(join(tmpdir(),'pulsestore-capacity-'+suffix+'.log'));
  emulator=spawn('java',['-jar',jar,'--host','127.0.0.1','--port',String(port),'--project_id','demo-pulsestore-rules'],{stdio:['ignore','pipe','pipe']});
  emulator.stdout.pipe(log,{end:false});emulator.stderr.pipe(log,{end:false});
  let ready=false;
  for(let i=0;i<120;i++){
    if(emulator.exitCode!==null)throw new Error('Emulator exited before startup');
    try{await fetch('http://'+host);ready=true;break;}catch{await new Promise(r=>setTimeout(r,500));}
  }
  if(!ready)throw new Error('Emulator startup timed out');
  console.log('CAPACITY MODE '+(expanded?'expanded proof':'original rules, client cap 100'));
  const child=spawn(process.execPath,['--test',fixture],{cwd:root,stdio:'inherit',env:{...process.env,FIRESTORE_EMULATOR_HOST:host,CAPACITY_RULES_FILE:join(root,rules)}});
  process.exitCode=await new Promise(resolve=>child.once('exit',c=>resolve(c??1)));
  log.end();
}finally{
  if(emulator)emulator.kill();
  await Promise.all(files.map(p=>unlink(join(root,p)).catch(()=>{})));
}
