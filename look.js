const fs=require('fs');
const s=fs.readFileSync('C:/Users/ud/Desktop/app-provisiona/server/src/app.ts','utf8');
const idx=s.indexOf('questions');
if(idx>=0) console.log(s.slice(idx-60,idx+60));
else console.log('no');
