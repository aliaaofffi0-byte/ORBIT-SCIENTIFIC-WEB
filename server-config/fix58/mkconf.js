// builds a pm2 config for orbit-backend that keeps its current environment and runs it as user "orbit"
const fs=require('fs');
const list=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const a=list.find(x=>x.name==='orbit-backend'); if(!a){console.error('orbit-backend not in pm2');process.exit(1);}
const e=a.pm2_env||{}; const src=e.env||{}; const env={};
const skip=/^(PM2_|pm_|PM2|NODE_APP_INSTANCE$|unique_id$|status$|name$|exec_|_$|OLDPWD$|PWD$|SHLVL$|SSH_|TERM$|LS_COLORS$|MAIL$|LOGNAME$|USER$|HOME$|XDG_|MOTD_SHOWN$|LANG$|LESS)/;
for(const [k,v] of Object.entries(src)){ if(typeof v!=='string'||skip.test(k)) continue; env[k]=v; }
env.HOME='/root/backend'; env.USER='orbit';
const conf={apps:[{name:'orbit-backend',script:e.pm_exec_path||'/root/backend/server.js',cwd:e.pm_cwd||'/root/backend',
 uid:'orbit',gid:'orbit',autorestart:true,max_memory_restart:e.max_memory_restart||314572800,env}]};
fs.writeFileSync(process.argv[3],'module.exports = '+JSON.stringify(conf,null,1)+';\n',{mode:0o600});
console.log('  pm2 config written ('+Object.keys(env).length+' settings kept, NODE_ENV='+(env.NODE_ENV||'from .env')+')');
