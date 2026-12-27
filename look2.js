const fs=require('fs');
const s=fs.readFileSync('C:/Users/ud/Desktop/app-provisiona/server/src/routes/learningRoutes.ts','utf8');
const i=s.indexOf('practiceLessonExam');
if(i>=0) console.log(s.slice(i-40,i+80));
else console.log('no');
