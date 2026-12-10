import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";

// Bulle posée sur l'écran du jeu à l'arrivée d'un message du chat : le chat est
// sous la console, souvent hors de vue.
const VISIBLE_MS = 5000;

export default function ChatBubble({ message, onOpen }) {
  const [shownId, setShownId] = useState(null);

  useEffect(() => {
    if (!message) return undefined;
    setShownId(message.id);
    const id = setTimeout(() => setShownId(null), VISIBLE_MS);
    return () => clearTimeout(id);
  }, [message]);

  if (!message || shownId !== message.id) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="absolute inset-x-2 bottom-2 flex items-center gap-2 rounded-xl bg-white/95 px-3 py-2 text-left text-sm shadow-lg"
    >
      <MessageCircle size={16} className="shrink-0 text-primary" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-semibold text-secondary">{message.author}</span>{" "}
        <span className="text-gray-700">{message.text}</span>
      </span>
    </button>
  );
}
