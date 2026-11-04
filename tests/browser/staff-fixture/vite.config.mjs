import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../..',import.meta.url));
export default defineConfig({
 root:new URL('.',import.meta.url).pathname,
 plugins:[{name:'isolated-staff-service',enforce:'pre',resolveId(source,importer){
   if(importer?.includes('/apps/web/src/')&&/\/(lib\/)?supabase$/.test(source))return new URL('./service.js',import.meta.url).pathname;
 }},react()],
 resolve:{alias:{'@shared':root+'/packages/shared'}},
 server:{host:'127.0.0.1',port:5174,fs:{allow:[root]}}
});
