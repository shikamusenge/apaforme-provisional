const {PrismaClient}=require('@prisma/client');
const p=new PrismaClient();
p.question.findUnique({where:{number:277},include:{contents:true}}).then(r=>{console.log(r ? r.contents.length : 'none');process.exit(0);}).catch(e=>{console.error(e.message);process.exit(1);});
