const http = require('http');
const req = http.request({hostname:'localhost',port:4100,path:'/api/admin/questions/cmv2fm1fd002k7qfp1nn96z8z',method:'DELETE',headers:{Authorization:'Bearer test'}},(res)=>{
  let d='';res.on('data',c=>d+=c);res.on('end',()=>{console.log(res.statusCode);console.log(d);process.exit(0);});
});
req.on('error',e=>{console.error(e.message);process.exit(1);});
req.end();
