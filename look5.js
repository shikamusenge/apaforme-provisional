const fs=require('fs');
const s=fs.readFileSync('C:/Users/ud/Desktop/app-provisiona/server/src/routes/questionRoutes.ts','utf8');
const i=s.indexOf('prisma.question.delete');
if(i>=0) console.log(s.slice(i-30,i+100));
else console.log('no');
