// builds a pm2 config for orbit-backend that keeps its current environment and runs it as user "orbit"
const fs=require('fs');
const list=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const NAME=process.argv[4]||'orbit-backend', USER=process.argv[5]||'orbit';
const a=list.find(x=>x.name===NAME); if(!a){console.error(NAME+' not in pm2');process.exit(1);}
const e=a.pm2_env||{}; const src=e.env||{}; const env={};
const skip=/^(PM2_|pm_|PM2|NODE_APP_INSTANCE$|unique_id$|status$|name$|exec_|_$|OLDPWD$|PWD$|SHLVL$|SSH_|TERM$|LS_COLORS$|MAIL$|LOGNAME$|USER$|HOME$|XDG_|MOTD_SHOWN$|LANG$|LESS)/;
for(const [k,v] of Object.entries(src)){ if(typeof v!=='string'||skip.test(k)) continue; env[k]=v; }
env.HOME=(a.pm2_env&&a.pm2_env.pm_cwd)||'/tmp'; env.USER=USER;
const conf={apps:[{name:NAME,script:e.pm_exec_path,cwd:e.pm_cwd,
 uid:USER,gid:USER,autorestart:true,max_memory_restart:e.max_memory_restart||314572800,env}]};
fs.writeFileSync(process.argv[3],'module.exports = '+JSON.stringify(conf,null,1)+';\n',{mode:0o600});
console.log('  pm2 config written ('+Object.keys(env).length+' settings kept, NODE_ENV='+(env.NODE_ENV||'from .env')+')');
