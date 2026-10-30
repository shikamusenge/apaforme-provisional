const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
p.lesson.findFirst({where:{slug:'load-signs'},include:{exam:{include:{questions:true}}}}).then(r=>{
  const ex = r.exam;
  console.log(ex.numQuestions + ',' + ex.questions.length + ',' + ex.status);
  process.exit(0);
}).catch(e=>{
  console.error(e.message);
  process.exit(1);
});
