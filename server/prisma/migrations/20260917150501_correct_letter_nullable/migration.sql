-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Question" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" INTEGER NOT NULL,
    "pattern" TEXT,
    "category" TEXT,
    "imagePath" TEXT,
    "correctLetter" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_Question" ("category", "correctLetter", "createdAt", "id", "imagePath", "number", "pattern") SELECT "category", "correctLetter", "createdAt", "id", "imagePath", "number", "pattern" FROM "Question";
DROP TABLE "Question";
ALTER TABLE "new_Question" RENAME TO "Question";
CREATE UNIQUE INDEX "Question_number_key" ON "Question"("number");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
