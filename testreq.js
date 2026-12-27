const http = require('http');
const req = http.get({hostname:'localhost',port:4100,path:'/api/pc/course/lesson/load-signs/exam/practice',headers:{Authorization:'Bearer bad'}},(res)=>{
  let d='';
  res.on('data',c=>d+=c);
  res.on('end',()=>{
    console.log(res.statusCode);
    console.log(d);
    process.exit(0);
  });
});
req.on('error',e=>{console.error(e.message);process.exit(1);});
