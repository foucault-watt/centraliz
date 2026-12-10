import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { MessageSquare, X } from "lucide-react";
import { fetchApi } from "../utils/api";

// Notification admin, sur tous les écrans : retours encore au statut
// « Nouveau ». Fermée, elle ne revient qu'à l'arrivée d'un retour plus récent.
const POLL_MS = 60000;
const SEEN_KEY = "centraliz.adminFeedbackSeen";

export default function AdminFeedbackNotif() {
  const { pathname } = useLocation();
  const [feedbacks, setFeedbacks] = useState([]);
  const [seen, setSeen] = useState(() => window.localStorage.getItem(SEEN_KEY) || "");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetchApi("/api/feedback/admin?status=new");
        const data = await response.json();
        if (!cancelled && data.success) setFeedbacks(data.feedbacks || []);
      } catch {
        // Nouvel essai à la prochaine actualisation.
      }
    };
    load();
    const id = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [pathname]);

  const latest = feedbacks.reduce((max, f) => (f.created_at > max ? f.created_at : max), "");
  if (pathname === "/feedback" || !latest || latest <= seen) return null;

  const dismiss = () => {
    window.localStorage.setItem(SEEN_KEY, latest);
    setSeen(latest);
  };
  const count = feedbacks.length;

  return (
    <div
      role="status"
      className="fixed bottom-20 left-4 z-50 flex items-center gap-1 rounded-full bg-primary py-1 pl-4 pr-1 text-sm font-semibold text-white shadow-xl md:bottom-4"
    >
      <Link to="/feedback" onClick={dismiss} className="flex items-center gap-2 py-2 text-white">
        <MessageSquare size={16} aria-hidden="true" />
        {count > 1 ? `${count} nouveaux retours` : "1 nouveau retour"}
      </Link>
      <button type="button" aria-label="Fermer" onClick={dismiss} className="rounded-full p-2 hover:bg-white/20">
        <X size={14} />
      </button>
    </div>
  );
}
