const fs=require('fs');
function walk(d){
  try{
    for(const f of fs.readdirSync(d)){
      const p=d+'/'+f;
      const st=fs.statSync(p);
      if(st.isDirectory()){walk(p);} else if(p.toLowerCase().includes('package')) console.log(p);
    }
  }catch(e){}
}
walk('C:/Users/ud/Desktop/app-provisiona');
