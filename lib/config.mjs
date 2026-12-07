import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
// Explicit project configuration wins over inherited desktop environment values.
try{const local=parseEnv(readFileSync(new URL('../.env',import.meta.url),'utf8'));for(const name of ['GEMINI_API_KEY','GEMINI_MODEL','PORT','DATA_DIR','COOKIE_SECURE','HOST','ALLOWED_HOSTS','BOOTSTRAP_TOKEN','SEED_DEMO_DATA'])if(Object.hasOwn(local,name))process.env[name]=local[name]}catch(e){if(e.code!=='ENOENT')throw e}
