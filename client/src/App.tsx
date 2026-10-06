import { Navigate, Route, Routes } from 'react-router-dom';
import PCLogin from './pages/PCLogin';
import PCExam from './pages/PCExam';
import AdminLogin from './pages/AdminLogin';
import AdminLayout from './pages/AdminLayout';
import AdminDashboard from './pages/AdminDashboard';
import AdminCandidates from './pages/AdminCandidates';
import AdminPCs from './pages/AdminPCs';
import AdminQuestions from './pages/AdminQuestions';
import AdminExams from './pages/AdminExams';
import AdminLessons from './pages/AdminLessons';
import AdminLessonEditor from './pages/AdminLessonEditor';
import AdminCourses from './pages/AdminCourses';
import Lessons from './pages/Lessons';
import LessonView from './pages/LessonView';
import LearnCourse from './pages/LearnCourse';
import LearnLesson from './pages/LearnLesson';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/pc" replace />} />
      <Route path="/pc" element={<PCLogin />} />
      <Route path="/pc/exam" element={<PCExam />} />
      <Route path="/lessons" element={<Lessons />} />
      <Route path="/lessons/:slug" element={<LessonView />} />
      <Route path="/learn" element={<LearnCourse />} />
      <Route path="/learn/:slug" element={<LearnLesson />} />

      <Route path="/admin/login" element={<AdminLogin />} />
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="candidates" element={<AdminCandidates />} />
        <Route path="pcs" element={<AdminPCs />} />
        <Route path="questions" element={<AdminQuestions />} />
        <Route path="exams" element={<AdminExams />} />
        <Route path="lessons" element={<AdminLessons />} />
        <Route path="lessons/:id" element={<AdminLessonEditor />} />
        <Route path="courses" element={<AdminCourses />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}