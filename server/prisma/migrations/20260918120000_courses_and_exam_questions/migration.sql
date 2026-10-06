-- CreateTable
CREATE TABLE "Course" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "category" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "CourseTitle" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "courseId" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    CONSTRAINT "CourseTitle_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CourseLesson" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "courseId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "CourseLesson_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CourseLesson_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Candidate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nationalId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "middleName" TEXT,
    "photoPath" TEXT,
    "preferredLang" TEXT NOT NULL DEFAULT 'KI',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "maxTrials" INTEGER,
    "durationMinutes" INTEGER,
    "assignedAt" DATETIME,
    "courseId" TEXT,
    "assignedExamId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Candidate_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Candidate_assignedExamId_fkey" FOREIGN KEY ("assignedExamId") REFERENCES "Exam" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Candidate" ("assignedAt", "createdAt", "durationMinutes", "firstName", "id", "lastName", "maxTrials", "middleName", "nationalId", "photoPath", "preferredLang", "status", "updatedAt") SELECT "assignedAt", "createdAt", "durationMinutes", "firstName", "id", "lastName", "maxTrials", "middleName", "nationalId", "photoPath", "preferredLang", "status", "updatedAt" FROM "Candidate";
DROP TABLE "Candidate";
ALTER TABLE "new_Candidate" RENAME TO "Candidate";
CREATE UNIQUE INDEX "Candidate_nationalId_key" ON "Candidate"("nationalId");
CREATE TABLE "new_Exam" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "timerMinutes" INTEGER NOT NULL DEFAULT 30,
    "passPercent" REAL NOT NULL DEFAULT 80,
    "numQuestions" INTEGER NOT NULL DEFAULT 40,
    "shuffleQuestions" BOOLEAN NOT NULL DEFAULT true,
    "shuffleOptions" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "courseId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Exam_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Exam" ("createdAt", "description", "id", "numQuestions", "passPercent", "shuffleOptions", "shuffleQuestions", "status", "timerMinutes", "title", "updatedAt") SELECT "createdAt", "description", "id", "numQuestions", "passPercent", "shuffleOptions", "shuffleQuestions", "status", "timerMinutes", "title", "updatedAt" FROM "Exam";
DROP TABLE "Exam";
ALTER TABLE "new_Exam" RENAME TO "Exam";
CREATE TABLE "new_Question" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" INTEGER NOT NULL,
    "pattern" TEXT,
    "category" TEXT,
    "imagePath" TEXT,
    "correctLetter" TEXT,
    "optionImageA" TEXT,
    "optionImageB" TEXT,
    "optionImageC" TEXT,
    "optionImageD" TEXT,
    "isCustom" BOOLEAN NOT NULL DEFAULT false,
    "customExamId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Question_customExamId_fkey" FOREIGN KEY ("customExamId") REFERENCES "Exam" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Question" ("category", "correctLetter", "createdAt", "id", "imagePath", "number", "optionImageA", "optionImageB", "optionImageC", "optionImageD", "pattern") SELECT "category", "correctLetter", "createdAt", "id", "imagePath", "number", "optionImageA", "optionImageB", "optionImageC", "optionImageD", "pattern" FROM "Question";
DROP TABLE "Question";
ALTER TABLE "new_Question" RENAME TO "Question";
CREATE UNIQUE INDEX "Question_number_key" ON "Question"("number");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Course_code_key" ON "Course"("code");

-- CreateIndex
CREATE UNIQUE INDEX "CourseTitle_courseId_lang_key" ON "CourseTitle"("courseId", "lang");

-- CreateIndex
CREATE INDEX "CourseLesson_courseId_order_idx" ON "CourseLesson"("courseId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "CourseLesson_courseId_lessonId_key" ON "CourseLesson"("courseId", "lessonId");

