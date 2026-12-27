const fs=require('fs');
const s=fs.readFileSync('C:/Users/ud/Desktop/app-provisiona/server/src/routes/learningRoutes.ts','utf8');
const i=s.indexOf('/exam/practice');
if(i>=0) console.log(s.slice(i-60,i+80));
else console.log('no');
