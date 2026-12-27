const fs=require('fs');
function search(d){
  try{
    for(const f of fs.readdirSync(d)){
      const p=d+'/'+f;
      const st=fs.statSync(p);
      if(st.isDirectory()){search(p);}
      else if(p.match(/\.(tsx?|jsx?)$/)){
        try{
          const s=fs.readFileSync(p,'utf8');
          if(s.includes('Payments received') || s.includes('package-income')){ console.log(p); return true; }
        }catch(e){}
      }
    }
  }catch(e){}
  return false;
}
search('C:/Users/ud/Desktop/app-provisiona/client/src');
search('C:/Users/ud/Desktop/app-provisiona/server/src');
