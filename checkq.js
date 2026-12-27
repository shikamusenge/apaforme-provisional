const {PrismaClient}=require('@prisma/client');
const p=new PrismaClient();
p.$queryRawUnsafe("SELECT count(*) as c FROM \"ExamAnswer\" WHERE \"questionId\"='cmv2fm1fd002k7qfp1nn96z8z'").then(r=>{console.log(JSON.stringify(r));process.exit(0);}).catch(e=>{console.error(e.message);process.exit(1);});
