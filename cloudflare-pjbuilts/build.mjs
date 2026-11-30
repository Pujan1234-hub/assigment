import {cp,mkdir,copyFile,rm,stat} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
const root=resolve('..'),dist=resolve('dist');
await rm(dist,{recursive:true,force:true});
await cp('site',dist,{recursive:true});
const files=["portfolio-premium-ui.css","pjbuilts-team-fix-preview-v1.css","pjbuilts-netsathi-dispatch-preview-v1.css","pjbuilts-original-intro.css","pjbuilts-original-intro.js","pjbuilts-team-fix-preview-v1.js","pjbuilts-netsathi-dispatch-preview-v1.js","portfolio-motion.js","portfolio-i18n.js","portfolio-netsathi.js","favicon.svg"];
for(const f of files){await mkdir(dirname(resolve(dist,f)),{recursive:true});await copyFile(resolve(root,f),resolve(dist,f));}
console.log('Public homepage and reviewed dependency files staged.');
