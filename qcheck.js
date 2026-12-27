const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
p.question.findUnique({ where: { id: 'cmv2fm1fd002k7qfp1nn96z8z' }, include: { _count: { select: { examAnswers: true, lessonQuizItems: true, lessonExamQuestions: true } } } })
  .then(r => { console.log(JSON.stringify(r)); process.exit(0); })
  .catch(e => { console.error(e.message); process.exit(1); });
