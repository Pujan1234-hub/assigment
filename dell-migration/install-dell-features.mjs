import {readFile,writeFile,copyFile,rename,unlink,stat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=path.resolve(process.argv[2]||'.');
const server=path.join(root,'server.mjs'),feature=path.join(root,'floodsafe-features.mjs'),candidate=path.join(root,'server.dell-candidate.mjs');
const expected='946598e683857c2cb5fc61b7e3401b9f3d88288f';
const gitBlob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const check=f=>{let r=spawnSync(process.execPath,['--check',f],{encoding:'utf8'});if(r.status!==0)throw Error('Syntax check failed: '+path.basename(f)+' '+String(r.stderr||'').slice(0,500))};
async function main(){
 const original=await readFile(server,'utf8');
 if(original.includes('DELL_FEATURES_V1')){const existing=await readFile(feature);if(gitBlob(existing)!==expected)throw Error('Existing add-on differs; no changes made');check(server);check(feature);console.log('ALREADY INSTALLED: website port 8791 only');return}
 if(!original.includes('FloodSafe Nepal Dell Gateway'))throw Error('Not the FloodSafe gateway; no files changed');
 const health=/\bif\s*\(\s*url\.pathname\s*===\s*['"]\/health['"]\s*\)/g;
 const start=/\basync\s+function\s+start\s*\(\s*\)\s*\{/g;
 if([...original.matchAll(health)].length!==1||[...original.matchAll(start)].length!==1)throw Error('Unexpected server layout; upload your actual server.mjs instead. No changes made');
 const updated="import {isDellFeature,serveDellFeature,startDellFeatures} from './floodsafe-features.mjs';\n// DELL_FEATURES_V1: only website port 8791\n"+original.replace(health,m=>"if(Number(process.env.FLOODSAFE_PORT||8787)===8791&&isDellFeature(url.pathname)){void serveDellFeature(url.pathname,res);return;}\n "+m).replace(start,m=>m+"\n if(Number(process.env.FLOODSAFE_PORT||8787)===8791)startDellFeatures();\n");
 const url='https://raw.githubusercontent.com/Pujan1234-hub/assigment/d4ae9b6663f7e1f2c1b95832934b271497542839/dell-migration/floodsafe-features.mjs';
 const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error('Module download HTTP '+response.status+'; no server changes');
 const buffer=Buffer.from(await response.arrayBuffer());
 if(buffer.length>1024*1024||gitBlob(buffer)!==expected)throw Error('Module integrity check failed; no server changes');
 let existing=false;try{const b=await readFile(feature);existing=true;if(gitBlob(b)!==expected)throw Error('Existing module differs; no server changes')}catch(e){if(e.code!=='ENOENT')throw e}
 if(!existing)await writeFile(feature,buffer,{flag:'wx'});
 let madeCandidate=false;try{await writeFile(candidate,updated,{flag:'wx'});madeCandidate=true;check(feature);check(candidate);
 // Verify the add-on loads and its allowlist rejects unrelated endpoints; no provider calls.
 const f=await import(pathToFileURL(feature).href);
 if(!f.isDellFeature('/public/v1/district-weather')||!f.isDellFeature('/public/v1/weather-frame/cloud/test')||f.isDellFeature('/health')||f.isDellFeature('/public/v1/feed/rivers'))throw Error('Route isolation check failed');
 const backup=server+'.before-dell-features-'+new Date().toISOString().replace(/[:.]/g,'-')+'.bak';
 await copyFile(server,backup,constants.COPYFILE_EXCL);
 await rename(candidate,server);madeCandidate=false;
 console.log('INSTALLED: website port 8791 only. Original server backed up to '+backup);
 console.log('No task, tunnel, sleep, staging port or database configuration was changed.');
 }catch(e){if(madeCandidate)await unlink(candidate).catch(()=>{});if(!existing)await unlink(feature).catch(()=>{});throw e}
}
main().catch(e=>{console.error('INSTALL STOPPED: '+e.message);process.exitCode=1});
