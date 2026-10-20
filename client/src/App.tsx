import { Navigate, Route, Routes } from 'react-router-dom';
import PCLogin from './pages/PCLogin';
import PCExam from './pages/PCExam';
import AdminLogin from './pages/AdminLogin';
import AdminLayout from './pages/AdminLayout';
import AdminDashboard from './pages/AdminDashboard';
import AdminAnalytics from './pages/AdminAnalytics';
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
import AdminPayments from './pages/AdminPayments';
import AdminUsers from './pages/AdminUsers';
import Home from './pages/Home';
import PortalGuard from './components/PortalGuard';
import PortalLogin from './pages/portal/PortalLogin';
import PortalRegister from './pages/portal/PortalRegister';
import PortalDashboard from './pages/portal/PortalDashboard';
import PortalCourse from './pages/portal/PortalCourse';
import PortalLesson from './pages/portal/PortalLesson';
import PortalShop from './pages/portal/PortalShop';
import PortalCheckout from './pages/portal/PortalCheckout';
import PortalPayments from './pages/portal/PortalPayments';
import PortalResults from './pages/portal/PortalResults';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/pc" element={<PCLogin />} />
      <Route path="/pc/exam" element={<PCExam />} />
      <Route path="/lessons" element={<Lessons />} />
      <Route path="/lessons/:slug" element={<LessonView />} />
      <Route path="/learn" element={<LearnCourse />} />
      <Route path="/learn/:slug" element={<LearnLesson />} />

      <Route path="/portal/login" element={<PortalLogin />} />
      <Route path="/portal/register" element={<PortalRegister />} />
      <Route
        path="/portal"
        element={
          <PortalGuard>
            <PortalDashboard />
          </PortalGuard>
        }
      />
      <Route
        path="/portal/course/:code"
        element={
          <PortalGuard>
            <PortalCourse />
          </PortalGuard>
        }
      />
      <Route
        path="/portal/lesson/:slug"
        element={
          <PortalGuard>
            <PortalLesson />
          </PortalGuard>
        }
      />
      <Route
        path="/portal/shop"
        element={
          <PortalGuard>
            <PortalShop />
          </PortalGuard>
        }
      />
      <Route
        path="/portal/checkout/:id"
        element={
          <PortalGuard>
            <PortalCheckout />
          </PortalGuard>
        }
      />
      <Route
        path="/portal/payments"
        element={
          <PortalGuard>
            <PortalPayments />
          </PortalGuard>
        }
      />
      <Route
        path="/portal/results"
        element={
          <PortalGuard>
            <PortalResults />
          </PortalGuard>
        }
      />

      <Route path="/admin/login" element={<AdminLogin />} />
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<AdminDashboard />} />
      <Route path="analytics" element={<AdminAnalytics />} />
        <Route path="candidates" element={<AdminCandidates />} />
        <Route path="pcs" element={<AdminPCs />} />
        <Route path="questions" element={<AdminQuestions />} />
        <Route path="exams" element={<AdminExams />} />
        <Route path="lessons" element={<AdminLessons />} />
        <Route path="lessons/:id" element={<AdminLessonEditor />} />
        <Route path="courses" element={<AdminCourses />} />
            <Route path="payments" element={<AdminPayments />} />
            <Route path="users" element={<AdminUsers />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}