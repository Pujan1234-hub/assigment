import {readFile,writeFile,copyFile,rename,unlink} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const root=path.resolve(process.argv[2]||'.'),file=path.join(root,'floodsafe-features.mjs'),candidate=path.join(root,'floodsafe-features-nasa-candidate.mjs');
const baseline='946598e683857c2cb5fc61b7e3401b9f3d88288f',expected='40e1d5bb60d027368403afc0a221df2d902af59e';
const hash=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
async function main(){const old=await readFile(file),h=hash(old);if(h===expected){console.log('NASA ALREADY INSTALLED');return}if(h!==baseline)throw Error('Existing module version differs; no changes');
const response=await fetch('https://raw.githubusercontent.com/Pujan1234-hub/assigment/f18e2ed397170658639e5d42d0a2557840af47fb/dell-migration/floodsafe-features-nasa-v2.mjs',{signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error('Download HTTP '+response.status);const b=Buffer.from(await response.arrayBuffer());if(hash(b)!==expected)throw Error('Integrity mismatch');await writeFile(candidate,b,{flag:'wx'});
try{if(spawnSync(process.execPath,['--check',candidate]).status!==0)throw Error('Syntax failed');const m=await import(pathToFileURL(candidate).href);const result=await m.testNasaGpm();console.log(JSON.stringify(result,null,2));if(result.pngWidth!==900||result.pngHeight!==550)throw Error('Unexpected image size');const backup=file+'.before-nasa-'+new Date().toISOString().replace(/[:.]/g,'-')+'.bak';await copyFile(file,backup,constants.COPYFILE_EXCL);await rename(candidate,file);console.log('NASA GPM INSTALLED; no server restart yet.');}
catch(e){await unlink(candidate).catch(()=>{});throw e}}
main().catch(e=>{console.error('NASA INSTALL STOPPED: '+e.message+'; existing service unchanged');process.exitCode=1});
