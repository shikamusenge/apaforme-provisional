-- DropIndex
DROP INDEX "ExamSession_examId_candidateId_key";

-- CreateIndex
CREATE INDEX "ExamSession_examId_candidateId_idx" ON "ExamSession"("examId", "candidateId");
