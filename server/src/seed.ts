import bcrypt from 'bcryptjs';
import { prisma } from './lib/prisma.js';
import { config } from './config.js';
import { toLanguage } from './utils/helpers.js';
import { ensureGazetteLessons } from './seedLessons.js';

export async function ensureAdmin() {
  const username = config.admin.username;
  let admin = await prisma.admin.findUnique({ where: { username } });

  if (!admin) {
    const passwordHash = await bcrypt.hash(config.admin.password, 10);
    admin = await prisma.admin.create({
      data: {
        username,
        passwordHash,
        name: 'Administrator',
        lang: toLanguage(config.admin.lang),
      },
    });
    console.log(`[seed] Created admin "${username}"`);
  }
  return admin;
}

// One demo lesson so /lessons is not empty on a fresh install: trilingual text
// blocks (with a real sign illustration taken from the question bank) and a
// practice quiz that reuses bank questions. Editable/deletable from the admin.
async function ensureDemoLesson() {
  if (await prisma.lesson.findFirst({ where: { slug: 'road-signs' } })) return;

  const withImage = await prisma.question.findFirst({
    where: { imagePath: { not: null } },
    orderBy: { number: 'asc' },
    select: { imagePath: true },
  });
  const quizQuestions = await prisma.question.findMany({
    where: { correctLetter: { not: null }, imagePath: { not: null } },
    orderBy: { number: 'asc' },
    take: 5,
    select: { id: true },
  });

  await prisma.lesson.create({
    data: {
      slug: 'road-signs',
      category: 'Signs',
      coverPath: withImage?.imagePath ?? null,
      status: 'PUBLISHED',
      order: 0,
      titles: {
        create: [
          { lang: 'EN', title: 'Road Signs', summary: 'Colours, shapes and what they ask you to do.' },
          { lang: 'KI', title: 'Ibimenyetso byo mu mihanda', summary: 'Ibara, imishindo n\'icyo bisaba.' },
          { lang: 'FR', title: 'Panneaux routiers', summary: 'Couleurs, formes et ce qu\'ils vous demandent.' },
        ],
      },
      blocks: {
        create: [
          {
            order: 0,
            contents: {
              create: [
                {
                  lang: 'EN',
                  heading: 'How to read a sign',
                  body: 'Shape and colour carry the meaning: red usually warns or forbids, blue gives an order, yellow warns of a specific hazard.\nRead the sign first, then the road around you — signs often repeat what the road markings already show.',
                },
                {
                  lang: 'KI',
                  heading: 'Uko usoma ikimenyetso',
                  body: 'Ishindo n\'ibara byica icyo icyo: ibara ry\'umuhondo ryaratara iherekane cyangwa buhagaranya, ibara ry\'ubuhuru ratanga amategeko, ibara ry\'umuhondo rikaba ryihariye.\nReba ikimenyetso mbere, nyuma reba inzira uri ku yo — ibimenyetso byinshi byisubiriza ibisigana by\'umutanda w\'umuhanda.',
                },
                {
                  lang: 'FR',
                  heading: 'Comment lire un panneau',
                  body: 'La forme et la couleur donnent le sens : le rouge interdit ou avertit, le bleu impose une règle, le jaune signale un danger précis.\nLisez d\'abord le panneau, puis la route : les panneaux répètent souvent ce que montre le marquage.',
                },
              ],
            },
          },
          {
            order: 1,
            imagePath: withImage?.imagePath ?? null,
            contents: {
              create: [
                {
                  lang: 'EN',
                  heading: 'Examples from the question bank',
                  body: 'The picture below is one of the illustrations used in the exam questions. Practise on the same pictures in the quiz tab.',
                },
                {
                  lang: 'KI',
                  heading: 'Uruhererekane rw\'ibibazo',
                  body: 'Ifoto iri hasi ni icyicaro gikoreshwa mu bibazo by\'ikuzamuka. Urikore ku mafoto ashobora no mu karushanwa k\'ibibazo.',
                },
                {
                  lang: 'FR',
                  heading: 'Exemples tirés de la banque de questions',
                  body: 'L\'image ci-dessous est l\'une des illustrations utilisées dans les questions. Entraînez-vous sur les mêmes images dans l\'onglet quiz.',
                },
              ],
            },
          },
        ],
      },
      quizItems: {
        create: quizQuestions.map((q, i) => ({ questionId: q.id, order: i })),
      },
    },
  });
  console.log(`[seed] Created demo lesson "road-signs" (2 blocks, ${quizQuestions.length} quiz questions)`);
}

async function main() {
  await ensureAdmin();

  const sampleExam = await prisma.exam.findFirst({ where: { title: 'APAFORME DS Provisional Test' } });
  if (!sampleExam) {
    await prisma.exam.create({
      data: {
        title: 'APAFORME DS Provisional Test',
        description: 'Official mock of the APAFORME DS provisional driving written test.',
        timerMinutes: 30,
        passPercent: 80,
        numQuestions: 40,
        shuffleQuestions: true,
        shuffleOptions: true,
        status: 'DRAFT',
      },
    });
    console.log('[seed] Created sample exam (DRAFT)');
  }

  await ensureDemoLesson();
  await ensureGazetteLessons();

  console.log('[seed] Done.');
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('src/seed.ts')) {
  main()
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}

export default main;