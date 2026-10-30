d=open('client/src/api/client.ts').read()
if "LessonExamAttemptHistoryItem" not in d:
    d=d.replace("  LessonPracticePayload,\n  MonitorPc,","  LessonExamAttemptHistoryItem,\n  LessonPracticePayload,\n  MonitorPc,")
m="""  pcLessonExamPractice: (token: string, slug: string) =>
    request<{ success: boolean; data: LessonPracticePayload }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/exam/practice`,
      {},
      token,
    ),
  pcLessonExamHistory: (token: string, slug: string) =>
    request<{ success: boolean; data: LessonExamAttemptHistoryItem[] }>(
      `/pc/course/lesson/${encodeURIComponent(slug)}/exam/history`,
      {},
      token,
    ),
"""
d=d.rstrip()
if d.endswith('};'):
    d=d[:-2]+m+'};\n'
open('client/src/api/client.ts','w').write(d)
print('ok')
