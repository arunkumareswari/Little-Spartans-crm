import { Route, Routes } from 'react-router-dom';
import { KidDetailPage } from './KidDetailPage';
import { KidsListPage } from './KidsListPage';

/** Admin → Kids: the list at /admin/kids, one kid at /admin/kids/:id. Parents live inside the kid record (no Parents page). */
export default function KidsPage() {
  return (
    <Routes>
      <Route index element={<KidsListPage />} />
      <Route path=":id" element={<KidDetailPage />} />
    </Routes>
  );
}
