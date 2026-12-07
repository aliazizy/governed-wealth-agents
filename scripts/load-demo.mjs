import '../lib/config.mjs';
import {copyFile,chmod} from 'node:fs/promises';
import {Store} from '../lib/store.mjs';
import {installDemo} from '../lib/demo.mjs';
const store=await new Store(process.env.DATA_DIR||'./data').init();
if(!store.db.settings.demoVersion){const backup=store.file+'.before-demo-'+Date.now()+'.bak';await copyFile(store.file,backup);await chmod(backup,0o600);console.log('Saved private backup before loading demo.');}
console.log(JSON.stringify(await installDemo(store)));
