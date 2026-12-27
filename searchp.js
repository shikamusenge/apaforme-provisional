const fs=require('fs');
function walk(d){
  try{for(const f of fs.readdirSync(d)){const p=d+'/'+f;const st=fs.statSync(p);if(st.isDirectory())walk(p);else if(p.endsWith('.ts')||p.endsWith('.js')){try{const s=fs.readFileSync(p,'utf8');if(s.includes('package-income'))console.log(p);}catch(e){}}}}catch(e){}
}
walk('C:/Users/ud/Desktop/app-provisiona/server/src');
walk('C:/Users/ud/Desktop/app-provisiona/client/src');
