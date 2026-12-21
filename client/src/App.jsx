import { Route, Routes } from 'react-router-dom';
import AppLayout from './components/AppLayout.jsx';
import GuestRoute from './components/GuestRoute.jsx';
import Layout from './components/Layout.jsx';
import RequireAuth from './components/RequireAuth.jsx';
import RequireRole from './components/RequireRole.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import HomePage from './pages/HomePage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import MyTasksPage from './pages/MyTasksPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import ProjectDetailsPage from './pages/ProjectDetailsPage.jsx';
import ProjectFormPage from './pages/ProjectFormPage.jsx';
import ProjectsPage from './pages/ProjectsPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import TaskDetailsPage from './pages/TaskDetailsPage.jsx';
import TaskFormPage from './pages/TaskFormPage.jsx';
import TaskListPage from './pages/TaskListPage.jsx';
import UsersPlaceholderPage from './pages/UsersPlaceholderPage.jsx';

/**
 * Route table.
 * - Public pages use the existing shell (navbar + footer).
 * - Login and registration are for signed-out users only.
 * - Dashboard and project pages need a signed-in user and use AppLayout.
 * - Role checks in the UI do not replace backend authorization.
 */
export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route element={<GuestRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route
            path="/projects/new"
            element={
              <RequireRole roles={['ADMIN', 'MANAGER']}>
                <ProjectFormPage />
              </RequireRole>
            }
          />
          <Route path="/projects/:id" element={<ProjectDetailsPage />} />
          <Route
            path="/projects/:id/edit"
            element={
              <RequireRole roles={['ADMIN', 'MANAGER']}>
                <ProjectFormPage />
              </RequireRole>
            }
          />
          <Route path="/projects/:projectId/tasks" element={<TaskListPage />} />
          <Route
            path="/projects/:projectId/tasks/new"
            element={
              <RequireRole roles={['ADMIN', 'MANAGER']}>
                <TaskFormPage />
              </RequireRole>
            }
          />
          <Route path="/tasks/:id" element={<TaskDetailsPage />} />
          <Route
            path="/tasks/:id/edit"
            element={
              <RequireRole roles={['ADMIN', 'MANAGER']}>
                <TaskFormPage />
              </RequireRole>
            }
          />
          <Route
            path="/users"
            element={
              <RequireRole roles={['ADMIN']}>
                <UsersPlaceholderPage />
              </RequireRole>
            }
          />
          <Route path="/tasks" element={<MyTasksPage />} />
          <Route path="/my-tasks" element={<MyTasksPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
