const fs = require('fs');
const s = fs.readFileSync('C:/Users/ud/Desktop/app-provisiona/client/src/api/types.ts','utf8');
const i = s.indexOf('LearnLessonDetail');
if(i>=0) console.log(s.slice(i, i+500));
else console.log('not found');
