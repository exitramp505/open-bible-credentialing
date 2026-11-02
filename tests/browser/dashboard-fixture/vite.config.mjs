import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../..',import.meta.url));
const fixtures=new URL('./data.js',import.meta.url).pathname;
export default defineConfig({
 root:new URL('.',import.meta.url).pathname,
 plugins:[{name:'isolated-dashboard-data',enforce:'pre',resolveId(source,importer){
   if(importer?.endsWith('/applicant/LiveApplicantHome.tsx')&&/\/lib\/(liveApplicant|references|doctrine|backgroundChecks|sitWaiver|applicationFee|uniquelyYou)$/.test(source))return fixtures;
   if(source.endsWith('/lib/applicantPathway')&&importer?.endsWith('/applicant/LiveApplicantHome.tsx'))return '\0fixture-pathway';
 },load(id){if(id==='\0fixture-pathway')return `export {getApplicantPathway} from ${JSON.stringify(fixtures)};export {applicantStepPath,isNativeLearningStep} from ${JSON.stringify(root+'/apps/web/src/lib/applicantPathway.ts')};`; }},react()],
 resolve:{alias:{'@shared':root+'/packages/shared'}},
 server:{host:'127.0.0.1',port:5173,fs:{allow:[root]}}
});
